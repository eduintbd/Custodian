import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { firstRow } from '../db/rows.js'

export interface TrusteeReportHolding {
  ticker: string
  assetName: string
  isin: string | null
  quantity: number
  closePrice: number
  cost: number
  marketValue: number
}

export interface TrusteeReport {
  navCalculationId: number
  trusteeId: number
  trusteeName: string
  fundId: number
  fundName: string
  fundCode: string
  amcName: string
  custodianName: string
  navDate: string
  totalAssets: number
  totalLiabilities: number
  netAssets: number
  unitsOutstanding: number
  navPerUnit: number
  unitHolderCount: number
  dematUnits: number
  certificateUnits: number
  holdings: TrusteeReportHolding[]
}

/** The custodian this ERP is operated by. */
export const CUSTODIAN_NAME = 'BRAC Bank PLC'

/**
 * Builds a trustee report from a published NAV.
 *
 * Only a published NAV is reportable. A trustee report certifies a number, and
 * a draft can still change; reg_trustee_reports additionally locks the report
 * to its nav_calculation_id so the two can never drift apart.
 */
export async function buildTrusteeReport(db: Db, navCalculationId: number): Promise<TrusteeReport> {
  const header = await sql<{
    id: number; status: string; nav_date: string
    total_assets: string; total_liabilities: string; net_assets: string
    units_outstanding: string; nav_per_unit: string
    fund_id: number; fund_name: string; fund_code: string
    amc_name: string; trustee_id: number; trustee_name: string
  }>`
    SELECT n.id, n.status, n.nav_date::text AS nav_date,
           n.total_assets, n.total_liabilities, n.net_assets,
           n.units_outstanding, n.nav_per_unit,
           f.id AS fund_id, f.fund_name, f.fund_code,
           a.name AS amc_name, t.id AS trustee_id, t.name AS trustee_name
    FROM fund_nav_calculations n
    JOIN fund_funds f    ON f.id = n.fund_id
    JOIN fund_amcs a     ON a.id = f.amc_id
    JOIN fund_trustees t ON t.id = f.trustee_id
    WHERE n.id = ${navCalculationId}
  `.execute(db)

  const nav = firstRow(header, `NAV calculation ${navCalculationId}`)

  if (nav.status !== 'published') {
    throw new Error(`only a published NAV can be reported to a trustee (currently ${nav.status})`)
  }

  const holdingRows = await sql<{
    ticker: string; asset_name: string; isin: string | null
    quantity: string; close_price: string; average_cost: string | null
  }>`
    SELECT a.ticker, a.asset_name, a.isin, h.total_quantity AS quantity,
           p.close_price, h.average_cost
    FROM fund_funds f
    JOIN cst_holdings h ON h.custody_account_id = f.custody_account_id
    JOIN cst_assets a   ON a.id = h.asset_id
    JOIN mkt_price_snapshots p
      ON p.asset_id = h.asset_id AND p.valuation_date = ${nav.nav_date}
    WHERE f.id = ${nav.fund_id} AND h.total_quantity > 0
    ORDER BY a.ticker
  `.execute(db)

  const registry = await sql<{
    holder_count: string; demat_units: string; certificate_units: string
  }>`
    SELECT COUNT(*)::text AS holder_count,
           COALESCE(SUM(units_held) FILTER (WHERE registry_type = 'demat_bo'), 0)::text
             AS demat_units,
           COALESCE(SUM(units_held) FILTER (WHERE registry_type = 'e_certificate'), 0)::text
             AS certificate_units
    FROM fund_unit_holders
    WHERE fund_id = ${nav.fund_id} AND status = 'active'
  `.execute(db)

  const reg = firstRow(registry, 'the unit registry summary')

  return {
    navCalculationId: Number(nav.id),
    trusteeId: Number(nav.trustee_id),
    trusteeName: nav.trustee_name,
    fundId: Number(nav.fund_id),
    fundName: nav.fund_name,
    fundCode: nav.fund_code,
    amcName: nav.amc_name,
    custodianName: CUSTODIAN_NAME,
    navDate: nav.nav_date,
    totalAssets: Number(nav.total_assets),
    totalLiabilities: Number(nav.total_liabilities),
    netAssets: Number(nav.net_assets),
    unitsOutstanding: Number(nav.units_outstanding),
    navPerUnit: Number(nav.nav_per_unit),
    unitHolderCount: Number(reg.holder_count),
    dematUnits: Number(reg.demat_units),
    certificateUnits: Number(reg.certificate_units),
    holdings: holdingRows.rows.map((h) => ({
      ticker: h.ticker,
      assetName: h.asset_name,
      isin: h.isin,
      quantity: Number(h.quantity),
      closePrice: Number(h.close_price),
      cost: Number(h.average_cost ?? 0) * Number(h.quantity),
      marketValue: Number(h.quantity) * Number(h.close_price),
    })),
  }
}
