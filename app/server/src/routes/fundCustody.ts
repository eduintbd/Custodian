import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { visibleFundIds } from '../scope/fundScope.js'

/**
 * Fund custody and cash control.
 *
 * BSEC (Mutual Fund) Rules 2025 moved fund cash under the custodian, with the
 * custodian structurally separate from the trustee. These endpoints are the
 * evidence for that: the bank accounts are custodian-operated and every
 * movement is attributable.
 */
export const fundCustodyRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  /** One row per fund: mandate, cash position, and the latest published NAV. */
  app.get('/api/fund-custody', async (request) => {
    const user = app.requireAuth(request)
    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { funds: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT f.id, f.fund_code, f.fund_name, f.fund_type, f.status, f.inception_date,
             a.name AS amc_name, t.name AS trustee_name,
             acc.account_number AS custody_account, acc.cdbl_bo_id,

             (SELECT COALESCE(SUM(c.amount), 0)
                FROM fund_cash_transactions c
                JOIN fund_bank_accounts b ON b.id = c.fund_bank_account_id
               WHERE b.fund_id = f.id AND c.status = 'executed')       AS cash_balance,

             (SELECT COUNT(*) FROM fund_bank_accounts b WHERE b.fund_id = f.id)
                                                                        AS bank_accounts,

             (SELECT COALESCE(SUM(h.market_value), 0)
                FROM cst_holdings h
               WHERE h.custody_account_id = f.custody_account_id)        AS securities_value,

             (SELECT COALESCE(SUM(uh.units_held), 0)
                FROM fund_unit_holders uh
               WHERE uh.fund_id = f.id AND uh.status = 'active')         AS units_outstanding,

             n.nav_per_unit AS latest_nav, n.nav_date AS latest_nav_date, n.status AS nav_status
      FROM fund_funds f
      JOIN fund_amcs a     ON a.id = f.amc_id
      JOIN fund_trustees t ON t.id = f.trustee_id
      LEFT JOIN cst_custody_accounts acc ON acc.id = f.custody_account_id
      LEFT JOIN LATERAL (
        SELECT nav_per_unit, nav_date, status
          FROM fund_nav_calculations
         WHERE fund_id = f.id AND status = 'published'
         ORDER BY nav_date DESC LIMIT 1
      ) n ON TRUE
      WHERE f.id = ANY(${allowed})
      ORDER BY a.name, f.fund_code
    `.execute(db)

    return { funds: rows.rows }
  })

  /** Cash movements for one fund, newest first. */
  app.get('/api/fund-custody/:id/cash', async (request, reply) => {
    const user = app.requireAuth(request)
    const fundId = Number((request.params as { id: string }).id)

    const allowed = await visibleFundIds(db, user)
    if (!allowed.includes(fundId)) {
      return reply.code(404).send({ error: 'fund not found' })
    }

    const accounts = await sql<Record<string, unknown>>`
      SELECT b.id, b.bank_name, b.account_number, b.account_type, b.status,
             COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'executed'), 0) AS balance
      FROM fund_bank_accounts b
      LEFT JOIN fund_cash_transactions c ON c.fund_bank_account_id = b.id
      WHERE b.fund_id = ${fundId}
      GROUP BY b.id
      ORDER BY b.account_type
    `.execute(db)

    const movements = await sql<Record<string, unknown>>`
      SELECT c.transaction_date, c.transaction_type, c.amount, c.counterparty,
             c.reference, c.status, b.account_number, b.account_type
      FROM fund_cash_transactions c
      JOIN fund_bank_accounts b ON b.id = c.fund_bank_account_id
      WHERE b.fund_id = ${fundId}
      ORDER BY c.transaction_date DESC, c.id DESC
      LIMIT 50
    `.execute(db)

    return { accounts: accounts.rows, movements: movements.rows }
  })
}
