import { afterAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { submitStatement, verifyLine } from '../src/assets/intakeService.js'

const db = createDb(process.env.DATABASE_URL!)

afterAll(async () => {
  await db.destroy()
})

async function fundId(code: string): Promise<number> {
  const r = await sql<{ id: number }>`
    SELECT id FROM fund_funds WHERE fund_code = ${code}`.execute(db)
  return Number(r.rows[0].id)
}

async function heldQuantity(fundCode: string, ticker: string): Promise<number> {
  const r = await sql<{ q: string | null }>`
    SELECT SUM(h.total_quantity)::text AS q
    FROM cst_holdings h
    JOIN cst_assets a ON a.id = h.asset_id
    JOIN fund_funds f ON f.custody_account_id = h.custody_account_id
    WHERE f.fund_code = ${fundCode} AND a.ticker = ${ticker}
  `.execute(db)
  return Number(r.rows[0].q ?? 0)
}

describe('asset registry intake', () => {
  it('a submitted statement starts unverified and posts no movement', async () => {
    const submission = await submitStatement(db, {
      fundId: await fundId('UCBBGF'),
      submittedBy: 1,
      fileName: 'ucb-holdings-test-1.pdf',
      lines: [{ ticker: 'GP', quantity: 100000, averageCost: 310 }],
    })

    expect(submission.status).toBe('submitted')

    const moves = await sql<{ n: string }>`
      SELECT COUNT(*)::text AS n FROM cst_holding_movements
      WHERE reference_type = 'asset_intake' AND reference_id = ${submission.id}
    `.execute(db)
    expect(Number(moves.rows[0].n)).toBe(0)
  })

  it('verifying a line posts a movement and moves the holding', async () => {
    const before = await heldQuantity('EKFUF', 'BRACBANK')

    const submission = await submitStatement(db, {
      fundId: await fundId('EKFUF'),
      submittedBy: 1,
      fileName: 'ekush-holdings-test.pdf',
      lines: [{ ticker: 'BRACBANK', quantity: 50000, averageCost: 55.25 }],
    })

    await verifyLine(db, submission.lines[0].id, 1)

    expect(await heldQuantity('EKFUF', 'BRACBANK') - before).toBe(50000)
  })

  it('a line cannot be verified twice', async () => {
    const submission = await submitStatement(db, {
      fundId: await fundId('EDGBEF'),
      submittedBy: 1,
      fileName: 'edge-holdings-test.pdf',
      lines: [{ ticker: 'BATBC', quantity: 1000, averageCost: 400 }],
    })

    await verifyLine(db, submission.lines[0].id, 1)
    await expect(verifyLine(db, submission.lines[0].id, 1)).rejects.toThrow(/already verified/)
  })

  it('rejects an unknown ticker rather than silently dropping the line', async () => {
    await expect(submitStatement(db, {
      fundId: await fundId('UCBBGF'),
      submittedBy: 1,
      fileName: 'bad-ticker.pdf',
      lines: [{ ticker: 'NOSUCHCO', quantity: 10, averageCost: 1 }],
    })).rejects.toThrow(/unknown ticker/)
  })

  it('rolls the submission to verified only when every line is done', async () => {
    const submission = await submitStatement(db, {
      fundId: await fundId('PFFMF'),
      submittedBy: 1,
      fileName: 'prime-two-lines.pdf',
      lines: [
        { ticker: 'GP', quantity: 500, averageCost: 300 },
        { ticker: 'SQURPHARMA', quantity: 700, averageCost: 200 },
      ],
    })

    await verifyLine(db, submission.lines[0].id, 1)
    const mid = await sql<{ status: string }>`
      SELECT status FROM cst_asset_submissions WHERE id = ${submission.id}`.execute(db)
    expect(mid.rows[0].status).toBe('part_verified')

    await verifyLine(db, submission.lines[1].id, 1)
    const done = await sql<{ status: string }>`
      SELECT status FROM cst_asset_submissions WHERE id = ${submission.id}`.execute(db)
    expect(done.rows[0].status).toBe('verified')
  })
})
