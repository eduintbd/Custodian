import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { approveNav, publishNav, runValuation } from '../nav/navService.js'
import { UnpricedAssetError } from '../nav/calculateNav.js'
import { visibleFundIds } from '../scope/fundScope.js'

const runBody = z.object({
  fundId: z.number().int().positive(),
  valuationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'valuationDate must be YYYY-MM-DD'),
  liabilities: z.array(z.object({
    lineType: z.enum(['payable', 'expense_provision', 'management_fee']),
    description: z.string().min(1),
    amount: z.number().nonnegative(),
  })).optional(),
})

export const navRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/nav/run', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_ops', 'custodian_manager')

    const parsed = runBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid payload' })
    }

    const allowed = await visibleFundIds(db, user)
    if (!allowed.includes(parsed.data.fundId)) {
      return reply.code(403).send({ error: 'fund is outside your scope' })
    }

    try {
      return await runValuation(db, { ...parsed.data, calculatedBy: user.sub })
    } catch (error) {
      // An unpriced holding is a distinct, expected outcome: it names the
      // assets so the custodian can capture the missing prices and retry.
      if (error instanceof UnpricedAssetError) {
        return reply.code(422).send({
          error: 'NAV cannot be computed: assets are held with no price for this date',
          unpricedTickers: error.tickers,
        })
      }
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.post('/api/nav/:id/approve', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_manager')
    try {
      await approveNav(db, Number((request.params as { id: string }).id), user.sub)
      return { ok: true }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.post('/api/nav/:id/publish', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_manager')
    try {
      await publishNav(db, Number((request.params as { id: string }).id), user.sub)
      return { ok: true }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.get('/api/nav', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { runs: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT n.id, n.nav_date, n.total_assets, n.total_liabilities, n.net_assets,
             n.units_outstanding, n.nav_per_unit, n.status,
             f.id AS fund_id, f.fund_name, f.fund_code,
             a.name AS amc_name, t.name AS trustee_name,
             maker.username   AS calculated_by_name,
             checker.username AS approved_by_name
      FROM fund_nav_calculations n
      JOIN fund_funds f    ON f.id = n.fund_id
      JOIN fund_amcs a     ON a.id = f.amc_id
      JOIN fund_trustees t ON t.id = f.trustee_id
      LEFT JOIN core_users maker   ON maker.id = n.calculated_by
      LEFT JOIN core_users checker ON checker.id = n.approved_by
      WHERE n.fund_id = ANY(${allowed})
      ORDER BY n.nav_date DESC, f.fund_code
      LIMIT 50
    `.execute(db)

    return { runs: rows.rows }
  })

  /** The arithmetic behind a run, so the number can be interrogated on screen. */
  app.get('/api/nav/:id/lines', async (request) => {
    app.requireAuth(request)
    const rows = await sql<Record<string, unknown>>`
      SELECT line_type, description, amount FROM fund_nav_line_items
      WHERE nav_calculation_id = ${Number((request.params as { id: string }).id)}
      ORDER BY line_type, id
    `.execute(db)
    return { lines: rows.rows }
  })
}
