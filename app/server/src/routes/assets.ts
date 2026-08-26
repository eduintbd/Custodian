import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { submitStatement, verifyLine } from '../assets/intakeService.js'
import { visibleFundIds } from '../scope/fundScope.js'

const submitBody = z.object({
  fundId: z.number().int().positive(),
  fileName: z.string().min(1),
  lines: z.array(z.object({
    ticker: z.string().min(1),
    quantity: z.number().positive(),
    averageCost: z.number().nonnegative(),
  })).min(1),
})

export const assetRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/assets/submissions', async (request, reply) => {
    const user = app.requireRole(request, 'asset_manager')

    const parsed = submitBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid payload' })
    }

    // An asset manager may only submit against their own funds.
    const allowed = await visibleFundIds(db, user)
    if (!allowed.includes(parsed.data.fundId)) {
      return reply.code(403).send({ error: 'fund is outside your asset manager scope' })
    }

    try {
      return await submitStatement(db, { ...parsed.data, submittedBy: user.sub })
    } catch (error) {
      return reply.code(422).send({ error: (error as Error).message })
    }
  })

  app.get('/api/assets/submissions', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { submissions: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT s.id, s.file_name, s.status, s.submitted_at,
             f.fund_name, f.fund_code, a.name AS amc_name,
             COUNT(l.id)                                      AS line_count,
             COUNT(l.id) FILTER (WHERE l.status = 'verified') AS verified_count
      FROM cst_asset_submissions s
      JOIN fund_funds f ON f.id = s.fund_id
      JOIN fund_amcs a  ON a.id = f.amc_id
      LEFT JOIN cst_asset_submission_lines l ON l.submission_id = s.id
      WHERE s.fund_id = ANY(${allowed})
      GROUP BY s.id, f.fund_name, f.fund_code, a.name
      ORDER BY s.submitted_at DESC
      LIMIT 50
    `.execute(db)

    return { submissions: rows.rows }
  })

  app.get('/api/assets/submissions/:id/lines', async (request, reply) => {
    const user = app.requireAuth(request)
    const id = Number((request.params as { id: string }).id)

    const allowed = await visibleFundIds(db, user)
    const owner = await sql<{ fund_id: number }>`
      SELECT fund_id FROM cst_asset_submissions WHERE id = ${id}`.execute(db)

    const fundId = owner.rows[0] ? Number(owner.rows[0].fund_id) : null
    if (fundId === null || !allowed.includes(fundId)) {
      return reply.code(404).send({ error: 'submission not found' })
    }

    const rows = await sql<Record<string, unknown>>`
      SELECT l.id, a.ticker, a.asset_name, l.quantity, l.average_cost, l.status
      FROM cst_asset_submission_lines l
      JOIN cst_assets a ON a.id = l.asset_id
      WHERE l.submission_id = ${id}
      ORDER BY a.ticker
    `.execute(db)

    return { lines: rows.rows }
  })

  app.post('/api/assets/lines/:id/verify', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_ops', 'custodian_manager')
    const id = Number((request.params as { id: string }).id)

    try {
      await verifyLine(db, id, user.sub)
      return { ok: true }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.get('/api/assets/holdings', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { holdings: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT f.id AS fund_id, f.fund_code, f.fund_name, a.name AS amc_name,
             ast.ticker, ast.asset_name, ast.isin, ast.asset_class, ast.issuer_name,
             h.total_quantity, h.free_quantity, h.pledged_quantity,
             h.average_cost, h.market_value, h.valuation_date
      FROM cst_holdings h
      JOIN cst_assets ast ON ast.id = h.asset_id
      JOIN fund_funds f   ON f.custody_account_id = h.custody_account_id
      JOIN fund_amcs a    ON a.id = f.amc_id
      WHERE f.id = ANY(${allowed}) AND h.total_quantity > 0
      ORDER BY a.name, f.fund_code, ast.asset_class, ast.ticker
    `.execute(db)

    return { holdings: rows.rows }
  })

  /**
   * Holdings summarised fund by fund, with an asset-class breakdown.
   *
   * One row per fund per asset class. Fund totals are summed client-side so
   * the same payload serves both the headline figure and the breakdown.
   */
  app.get('/api/assets/holdings/summary', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { summary: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT f.id AS fund_id, f.fund_code, f.fund_name,
             a.name AS amc_name, t.name AS trustee_name,
             ast.asset_class,
             COUNT(*)                                        AS positions,
             SUM(h.total_quantity)                           AS quantity,
             SUM(h.total_quantity * COALESCE(h.average_cost, 0)) AS cost,
             SUM(COALESCE(h.market_value, 0))                AS market_value,
             MAX(h.valuation_date)                           AS valued_at
      FROM cst_holdings h
      JOIN cst_assets ast ON ast.id = h.asset_id
      JOIN fund_funds f   ON f.custody_account_id = h.custody_account_id
      JOIN fund_amcs a    ON a.id = f.amc_id
      JOIN fund_trustees t ON t.id = f.trustee_id
      WHERE f.id = ANY(${allowed}) AND h.total_quantity > 0
      GROUP BY f.id, f.fund_code, f.fund_name, a.name, t.name, ast.asset_class
      ORDER BY a.name, f.fund_code, ast.asset_class
    `.execute(db)

    return { summary: rows.rows }
  })

  /** Instrument master, for building a submission. */
  app.get('/api/assets/securities', async (request) => {
    app.requireAuth(request)
    const rows = await sql<Record<string, unknown>>`
      SELECT id, ticker, asset_name, isin, asset_type, market_id
      FROM cst_assets WHERE is_active = TRUE ORDER BY ticker
    `.execute(db)
    return { securities: rows.rows }
  })
}
