import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { firstRow } from '../db/rows.js'
import { calculateNav, type Liability, type PricedHolding } from './calculateNav.js'

export interface RunValuationInput {
  fundId: number
  valuationDate: string
  calculatedBy: number
  liabilities?: Liability[]
}

export interface NavRun {
  id: number
  status: string
  totalAssets: number
  totalLiabilities: number
  netAssets: number
  navPerUnit: number
  unitsOutstanding: number
}

/**
 * Runs a valuation and persists it as a draft.
 *
 * A published date is never overwritten. A published NAV is the number a
 * trustee report certifies, so it has to be immutable; a draft for the same
 * date is replaced rather than duplicated.
 */
export async function runValuation(db: Db, input: RunValuationInput): Promise<NavRun> {
  return db.transaction().execute(async (trx) => {
    const existing = await sql<{ id: number; status: string }>`
      SELECT id, status FROM fund_nav_calculations
      WHERE fund_id = ${input.fundId} AND nav_date = ${input.valuationDate}
    `.execute(trx)

    if (existing.rows[0]?.status === 'published') {
      throw new Error(
        `NAV for ${input.valuationDate} is already published and cannot be recalculated`)
    }

    const holdingRows = await sql<{
      asset_id: number; ticker: string; quantity: string
      close_price: string | null; asset_class: string
    }>`
      SELECT h.asset_id, a.ticker, a.asset_class, h.total_quantity AS quantity, p.close_price
      FROM fund_funds f
      JOIN cst_holdings h ON h.custody_account_id = f.custody_account_id
      JOIN cst_assets a   ON a.id = h.asset_id
      LEFT JOIN mkt_price_snapshots p
             ON p.asset_id = h.asset_id AND p.valuation_date = ${input.valuationDate}
      WHERE f.id = ${input.fundId} AND h.total_quantity > 0
      ORDER BY a.asset_class, a.ticker
    `.execute(trx)

    const holdings: PricedHolding[] = holdingRows.rows.map((r) => ({
      assetId: Number(r.asset_id),
      ticker: r.ticker,
      quantity: Number(r.quantity),
      closePrice: r.close_price === null ? null : Number(r.close_price),
      assetClass: r.asset_class,
    }))

    const unitsRow = await sql<{ units: string }>`
      SELECT COALESCE(SUM(units_held), 0)::text AS units
      FROM fund_unit_holders WHERE fund_id = ${input.fundId} AND status = 'active'
    `.execute(trx)

    const unitsOutstanding = Number(firstRow(unitsRow, 'units outstanding').units)

    // Throws UnpricedAssetError or the zero-units error; both roll back.
    const result = calculateNav({
      holdings,
      liabilities: input.liabilities ?? [],
      unitsOutstanding,
    })

    if (existing.rows[0]) {
      const priorId = Number(existing.rows[0].id)
      await sql`DELETE FROM fund_nav_line_items WHERE nav_calculation_id = ${priorId}`.execute(trx)
      await sql`DELETE FROM fund_nav_calculations WHERE id = ${priorId}`.execute(trx)
    }

    const inserted = await sql<{ id: number; status: string }>`
      INSERT INTO fund_nav_calculations
        (fund_id, nav_date, total_assets, total_liabilities, net_assets,
         units_outstanding, nav_per_unit, status, calculated_by)
      VALUES
        (${input.fundId}, ${input.valuationDate}, ${result.totalAssets},
         ${result.totalLiabilities}, ${result.netAssets}, ${unitsOutstanding},
         ${result.navPerUnit}, 'draft', ${input.calculatedBy})
      RETURNING id, status
    `.execute(trx)

    const navRow = firstRow(inserted, 'the inserted NAV calculation')
    const navId = Number(navRow.id)

    for (const item of result.lineItems) {
      await sql`
        INSERT INTO fund_nav_line_items (nav_calculation_id, line_type, description, amount)
        VALUES (${navId}, ${item.lineType}, ${item.description}, ${item.amount})
      `.execute(trx)
    }

    // Write market value back so cost and market sit side by side on holdings.
    for (const h of holdings) {
      await sql`
        UPDATE cst_holdings
        SET market_value = ${h.quantity * h.closePrice!}, valuation_date = ${input.valuationDate}
        WHERE asset_id = ${h.assetId}
          AND custody_account_id =
              (SELECT custody_account_id FROM fund_funds WHERE id = ${input.fundId})
      `.execute(trx)
    }

    return {
      id: navId,
      status: navRow.status,
      totalAssets: result.totalAssets,
      totalLiabilities: result.totalLiabilities,
      netAssets: result.netAssets,
      navPerUnit: result.navPerUnit,
      unitsOutstanding,
    }
  })
}

/** Approves a draft. The maker may not be the checker. */
export async function approveNav(db: Db, navId: number, approvedBy: number): Promise<void> {
  const row = await sql<{ calculated_by: number; status: string }>`
    SELECT calculated_by, status FROM fund_nav_calculations WHERE id = ${navId}
  `.execute(db)

  const nav = row.rows[0]
  if (!nav) throw new Error(`NAV run ${navId} not found`)
  if (nav.status !== 'draft') throw new Error(`NAV run ${navId} is ${nav.status}, not draft`)
  if (Number(nav.calculated_by) === approvedBy) {
    throw new Error('maker-checker: a user cannot approve their own NAV calculation')
  }

  await sql`
    UPDATE fund_nav_calculations
    SET status = 'approved', approved_by = ${approvedBy}
    WHERE id = ${navId}
  `.execute(db)

  await sql`
    INSERT INTO core_approval_requests
      (entity_type, entity_id, action, requested_by, approved_by, status, resolved_at)
    VALUES
      ('fund_nav_calculations', ${navId}, 'approve', ${Number(nav.calculated_by)},
       ${approvedBy}, 'approved', NOW())
  `.execute(db)
}

/** Publishes an approved NAV, making it immutable and reportable. */
export async function publishNav(db: Db, navId: number, publishedBy: number): Promise<void> {
  const row = await sql<{ status: string }>`
    SELECT status FROM fund_nav_calculations WHERE id = ${navId}`.execute(db)

  const status = row.rows[0]?.status
  if (status !== 'approved') {
    throw new Error(`only an approved NAV can be published (currently ${status ?? 'missing'})`)
  }

  await sql`UPDATE fund_nav_calculations SET status = 'published' WHERE id = ${navId}`.execute(db)

  await sql`
    INSERT INTO core_approval_requests
      (entity_type, entity_id, action, requested_by, approved_by, status, resolved_at)
    VALUES
      ('fund_nav_calculations', ${navId}, 'publish', ${publishedBy},
       ${publishedBy}, 'approved', NOW())
  `.execute(db)
}
