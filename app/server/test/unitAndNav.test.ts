import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { createHolder, subscribe } from '../src/units/unitService.js'
import { approveNav, publishNav, runValuation } from '../src/nav/navService.js'
import { captureSnapshot } from '../src/prices/captureSnapshot.js'
import { SeededPriceSource } from '../src/prices/SeededPriceSource.js'
import { submitStatement, verifyLine } from '../src/assets/intakeService.js'

const db = createDb(process.env.DATABASE_URL!)

// A date of its own so these runs never collide with manual demo activity.
const VALUATION_DATE = '2026-08-27'
const FUND = 'UCBBGF'

let fundId: number
let opsId: number
let mgrId: number

beforeAll(async () => {
  const f = await sql<{ id: number }>`
    SELECT id FROM fund_funds WHERE fund_code = ${FUND}`.execute(db)
  fundId = Number(f.rows[0].id)

  const u = await sql<{ id: number; username: string }>`
    SELECT id, username FROM core_users WHERE username IN ('cust.ops', 'cust.mgr')`.execute(db)
  opsId = Number(u.rows.find((r) => r.username === 'cust.ops')!.id)
  mgrId = Number(u.rows.find((r) => r.username === 'cust.mgr')!.id)

  // Clear any prior run for this date so the suite is repeatable.
  await sql`
    DELETE FROM fund_nav_line_items WHERE nav_calculation_id IN
      (SELECT id FROM fund_nav_calculations WHERE fund_id = ${fundId} AND nav_date = ${VALUATION_DATE})
  `.execute(db)
  await sql`
    DELETE FROM fund_nav_calculations WHERE fund_id = ${fundId} AND nav_date = ${VALUATION_DATE}
  `.execute(db)

  // The fund needs at least one priced holding to value.
  const sub = await submitStatement(db, {
    fundId, submittedBy: opsId, fileName: 'nav-suite-holdings.pdf',
    lines: [{ ticker: 'GP', quantity: 1000, averageCost: 300 }],
  })
  await verifyLine(db, sub.lines[0].id, opsId)
  await captureSnapshot(db, new SeededPriceSource(), VALUATION_DATE, opsId)
})

afterAll(async () => {
  await db.destroy()
})

describe('unit registry', () => {
  it('blocks a subscription when KYC is not verified', async () => {
    const holder = await createHolder(db, {
      fundId, holderName: 'Unverified Investor Ltd', holderType: 'institutional',
      registryType: 'demat_bo', taxId: `TIN-P-${Date.now()}`, kycStatus: 'pending',
    })

    await expect(
      subscribe(db, { holderId: holder.id, units: 1000, pricePerUnit: 10, executedBy: opsId }),
    ).rejects.toThrow(/KYC status pending/)
  })

  it('issues units into the demat BO registry when KYC is verified', async () => {
    const holder = await createHolder(db, {
      fundId, holderName: 'Verified Demat Investor', holderType: 'individual',
      registryType: 'demat_bo', taxId: `TIN-D-${Date.now()}`, kycStatus: 'verified',
    })

    const result = await subscribe(db, {
      holderId: holder.id, units: 50000, pricePerUnit: 10.5, executedBy: opsId,
    })

    expect(result.unitsHeld).toBe(50000)
    expect(result.certificate).toBeNull()
  })

  it('issues a certificate with a contiguous distinctive range for a non-BO holder', async () => {
    const holder = await createHolder(db, {
      fundId, holderName: 'Certificate Investor', holderType: 'individual',
      registryType: 'e_certificate', taxId: `TIN-C-${Date.now()}`, kycStatus: 'verified',
    })

    const result = await subscribe(db, {
      holderId: holder.id, units: 2000, pricePerUnit: 10.5, executedBy: opsId,
    })

    expect(result.certificate).not.toBeNull()
    expect(result.certificate!.units).toBe(2000)
    expect(result.certificate!.distinctiveTo - result.certificate!.distinctiveFrom + 1).toBe(2000)
  })
})

describe('NAV lifecycle', () => {
  it('persists a draft whose holding line items sum to total assets', async () => {
    const run = await runValuation(db, {
      fundId, valuationDate: VALUATION_DATE, calculatedBy: opsId,
    })

    expect(run.status).toBe('draft')
    expect(run.unitsOutstanding).toBeGreaterThan(0)

    const items = await sql<{ total: string }>`
      SELECT COALESCE(SUM(amount), 0)::text AS total FROM fund_nav_line_items
      WHERE nav_calculation_id = ${run.id} AND line_type = 'holding_valuation'
    `.execute(db)

    expect(Number(items.rows[0].total)).toBeCloseTo(run.totalAssets, 2)
  })

  it('computes NAV per unit as net assets divided by units outstanding', async () => {
    const run = await runValuation(db, {
      fundId, valuationDate: VALUATION_DATE, calculatedBy: opsId,
      liabilities: [{ lineType: 'management_fee', description: 'Management fee', amount: 1000 }],
    })

    expect(run.netAssets).toBeCloseTo(run.totalAssets - run.totalLiabilities, 2)
    expect(run.navPerUnit).toBeCloseTo(run.netAssets / run.unitsOutstanding, 5)
  })

  it('refuses to let the maker approve their own run', async () => {
    const run = await runValuation(db, {
      fundId, valuationDate: VALUATION_DATE, calculatedBy: opsId,
    })
    await expect(approveNav(db, run.id, opsId)).rejects.toThrow(/cannot approve their own/)
  })

  it('refuses to publish a run that is not yet approved', async () => {
    const run = await runValuation(db, {
      fundId, valuationDate: VALUATION_DATE, calculatedBy: opsId,
    })
    await expect(publishNav(db, run.id, mgrId)).rejects.toThrow(/only an approved NAV/)
  })

  it('allows a different user to approve, then publish, then refuses recalculation', async () => {
    const run = await runValuation(db, {
      fundId, valuationDate: VALUATION_DATE, calculatedBy: opsId,
    })

    await approveNav(db, run.id, mgrId)
    await publishNav(db, run.id, mgrId)

    const r = await sql<{ status: string }>`
      SELECT status FROM fund_nav_calculations WHERE id = ${run.id}`.execute(db)
    expect(r.rows[0].status).toBe('published')

    await expect(
      runValuation(db, { fundId, valuationDate: VALUATION_DATE, calculatedBy: opsId }),
    ).rejects.toThrow(/already published/)
  })
})
