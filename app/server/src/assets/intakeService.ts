import { sql } from 'kysely'
import type { Db } from '../db/client.js'

export interface SubmissionLineInput {
  ticker: string
  quantity: number
  averageCost: number
}

export interface SubmitStatementInput {
  fundId: number
  submittedBy: number
  fileName: string
  lines: SubmissionLineInput[]
}

export interface Submission {
  id: number
  status: string
  lines: { id: number; ticker: string; quantity: number }[]
}

/**
 * Records an asset manager's holdings statement.
 *
 * Nothing enters the registry here. Lines sit pending until a custodian
 * verifies them individually — the asset manager's word is a claim, not a
 * position.
 */
export async function submitStatement(db: Db, input: SubmitStatementInput): Promise<Submission> {
  return db.transaction().execute(async (trx) => {
    const sub = await sql<{ id: number; status: string }>`
      INSERT INTO cst_asset_submissions (fund_id, file_name, submitted_by)
      VALUES (${input.fundId}, ${input.fileName}, ${input.submittedBy})
      RETURNING id, status
    `.execute(trx)

    const header = sub.rows[0]
    if (!header) throw new Error('failed to create submission')

    const submissionId = Number(header.id)
    const lines: Submission['lines'] = []

    for (const line of input.lines) {
      const asset = await sql<{ id: number }>`
        SELECT id FROM cst_assets WHERE ticker = ${line.ticker}
      `.execute(trx)

      // Rolls the whole submission back: a partially recorded statement is
      // worse than a rejected one.
      const assetRow = asset.rows[0]
      if (!assetRow) {
        throw new Error(`unknown ticker: ${line.ticker}`)
      }

      const inserted = await sql<{ id: number }>`
        INSERT INTO cst_asset_submission_lines
          (submission_id, asset_id, quantity, average_cost)
        VALUES
          (${submissionId}, ${Number(assetRow.id)}, ${line.quantity}, ${line.averageCost})
        RETURNING id
      `.execute(trx)

      const insertedRow = inserted.rows[0]
      if (!insertedRow) throw new Error(`failed to record line for ${line.ticker}`)

      lines.push({ id: Number(insertedRow.id), ticker: line.ticker, quantity: line.quantity })
    }

    return { id: submissionId, status: header.status, lines }
  })
}

/**
 * Verifies one line and posts it to the immutable movement ledger, which the
 * existing fn_holdings_sync trigger (V014) folds into cst_holdings.
 */
export async function verifyLine(db: Db, lineId: number, verifiedBy: number): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const line = await sql<{
      id: number
      status: string
      asset_id: number
      quantity: string
      average_cost: string | null
      custody_account_id: number | null
      submission_id: number
    }>`
      SELECT l.id, l.status, l.asset_id, l.quantity, l.average_cost,
             f.custody_account_id, l.submission_id
      FROM cst_asset_submission_lines l
      JOIN cst_asset_submissions s ON s.id = l.submission_id
      JOIN fund_funds f            ON f.id = s.fund_id
      WHERE l.id = ${lineId}
      FOR UPDATE OF l
    `.execute(trx)

    const row = line.rows[0]
    if (!row) throw new Error(`submission line ${lineId} not found`)
    if (row.status === 'verified') throw new Error(`line ${lineId} is already verified`)
    if (row.custody_account_id === null) {
      throw new Error('fund has no custody account; run the seed to create one')
    }

    await sql`
      UPDATE cst_asset_submission_lines
      SET status = 'verified', verified_by = ${verifiedBy}, verified_at = NOW()
      WHERE id = ${lineId}
    `.execute(trx)

    await sql`
      INSERT INTO cst_holding_movements
        (custody_account_id, asset_id, movement_type, quantity,
         reference_type, reference_id, narration, movement_date, posted_by)
      VALUES
        (${Number(row.custody_account_id)}, ${Number(row.asset_id)}, 'receipt', ${row.quantity},
         'asset_intake', ${Number(row.submission_id)},
         'Verified from asset manager holdings statement', CURRENT_DATE, ${verifiedBy})
    `.execute(trx)

    if (row.average_cost !== null) {
      await sql`
        UPDATE cst_holdings SET average_cost = ${row.average_cost}
        WHERE custody_account_id = ${Number(row.custody_account_id)}
          AND asset_id = ${Number(row.asset_id)}
      `.execute(trx)
    }

    // Roll the parent submission forward: verified only when nothing pends.
    await sql`
      UPDATE cst_asset_submissions s
      SET status = CASE
        WHEN NOT EXISTS (
          SELECT 1 FROM cst_asset_submission_lines
          WHERE submission_id = s.id AND status = 'pending'
        ) THEN 'verified' ELSE 'part_verified' END
      WHERE s.id = ${Number(row.submission_id)}
    `.execute(trx)
  })
}
