import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { firstRow } from '../db/rows.js'

export interface CreateHolderInput {
  fundId: number
  holderName: string
  holderType: 'individual' | 'institutional'
  registryType: 'demat_bo' | 'e_certificate'
  taxId: string
  kycStatus: 'pending' | 'verified' | 'expired' | 'rejected'
}

export interface SubscribeInput {
  holderId: number
  units: number
  pricePerUnit: number
  executedBy: number
}

export interface SubscribeResult {
  transactionId: number
  unitsHeld: number
  certificate: {
    certificateNumber: string
    folioNumber: string
    distinctiveFrom: number
    distinctiveTo: number
    units: number
  } | null
}

/**
 * Creates a unit holder and its KYC profile.
 *
 * Per V024 a unit holder is NOT a custody client — the custodian's clients are
 * the mutual funds. The KYC profile therefore hangs off the unit holder
 * directly via aml_kyc_profiles.unit_holder_id.
 */
export async function createHolder(db: Db, input: CreateHolderInput): Promise<{ id: number }> {
  return db.transaction().execute(async (trx) => {
    const holder = await sql<{ id: number }>`
      INSERT INTO fund_unit_holders
        (fund_id, holder_name, holder_type, tax_id, registry_type, status, cdbl_bo_id)
      VALUES
        (${input.fundId}, ${input.holderName}, ${input.holderType}, ${input.taxId},
         ${input.registryType}, 'active',
         -- A CDBL BO id is required for a demat holder and forbidden for a
         -- certificate holder; V025 enforces that with a CHECK constraint.
         ${input.registryType === 'demat_bo' ? 'PENDING' : null})
      RETURNING id
    `.execute(trx)

    const holderId = Number(firstRow(holder, 'the inserted unit holder').id)

    // CDBL BO ids are 16 digits. Derived from the holder id so it is stable and
    // unique; a live integration would receive this from CDBL instead.
    if (input.registryType === 'demat_bo') {
      await sql`
        UPDATE fund_unit_holders
        SET cdbl_bo_id = '1204' || LPAD(${holderId}::text, 12, '0')
        WHERE id = ${holderId}
      `.execute(trx)
    }

    await sql`
      INSERT INTO aml_kyc_profiles
        (unit_holder_id, kyc_status, risk_rating, verification_method)
      VALUES (${holderId}, ${input.kycStatus}, 'medium', 'manual')
    `.execute(trx)

    return { id: holderId }
  })
}

/**
 * Accepts a subscription and issues units.
 *
 * The KYC gate lives in the V020/V024 trigger, so it cannot be bypassed by
 * writing to the table directly. Certificate holders additionally receive a
 * certificate carrying a contiguous distinctive number range.
 */
export async function subscribe(db: Db, input: SubscribeInput): Promise<SubscribeResult> {
  return db.transaction().execute(async (trx) => {
    const holderRow = await sql<{
      id: number; fund_id: number; registry_type: string; tax_id: string | null
    }>`
      SELECT id, fund_id, registry_type, tax_id
      FROM fund_unit_holders WHERE id = ${input.holderId} FOR UPDATE
    `.execute(trx)

    const holder = holderRow.rows[0]
    if (!holder) throw new Error(`unit holder ${input.holderId} not found`)

    const fundId = Number(holder.fund_id)
    const amount = input.units * input.pricePerUnit

    // Raises if KYC is not verified.
    const tx = await sql<{ id: number }>`
      INSERT INTO fund_unit_transactions
        (fund_id, unit_holder_id, transaction_type, units, price_per_unit,
         amount, transaction_date, status)
      VALUES
        (${fundId}, ${Number(holder.id)}, 'subscription', ${input.units},
         ${input.pricePerUnit}, ${amount}, CURRENT_DATE, 'executed')
      RETURNING id
    `.execute(trx)

    const transactionId = Number(firstRow(tx, 'the inserted unit transaction').id)
    let certificate: SubscribeResult['certificate'] = null

    if (holder.registry_type === 'e_certificate') {
      // Distinctive numbers run contiguously across the fund's certificates.
      const highest = await sql<{ max_to: string | null }>`
        SELECT MAX(c.distinctive_to)::text AS max_to
        FROM fund_unit_certificates c
        JOIN fund_unit_holders h ON h.id = c.unit_holder_id
        WHERE h.fund_id = ${fundId}
      `.execute(trx)

      const from = Number(firstRow(highest, 'the highest distinctive number').max_to ?? 0) + 1
      const to = from + input.units - 1
      const certificateNumber = `CERT-${fundId}-${transactionId}`
      const folioNumber = `FOLIO-${holder.tax_id ?? holder.id}`

      await sql`
        INSERT INTO fund_unit_certificates
          (unit_holder_id, unit_transaction_id, certificate_number, folio_number,
           distinctive_from, distinctive_to, units, status, issued_by)
        VALUES
          (${Number(holder.id)}, ${transactionId}, ${certificateNumber}, ${folioNumber},
           ${from}, ${to}, ${input.units}, 'active', ${input.executedBy})
      `.execute(trx)

      certificate = {
        certificateNumber,
        folioNumber,
        distinctiveFrom: from,
        distinctiveTo: to,
        units: input.units,
      }
    }

    const balance = await sql<{ units_held: string }>`
      SELECT units_held FROM fund_unit_holders WHERE id = ${Number(holder.id)}
    `.execute(trx)

    const held = Number(firstRow(balance, 'the updated unit balance').units_held)
    return { transactionId, unitsHeld: held, certificate }
  })
}
