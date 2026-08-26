import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { firstRow } from '../db/rows.js'
import { buildTrusteeReport, type TrusteeReport } from './trusteeReport.js'

export interface ValidationError {
  errorType: 'missing_data' | 'mismatch' | 'threshold_breach'
  severity: 'warning' | 'error'
  message: string
}

export interface BsecMonthlyReport extends TrusteeReport {
  reportType: 'rule_15_monthly'
  regulator: 'BSEC'
  periodFrom: string
  periodTo: string
  subscriptionsInPeriod: number
  validationErrors: ValidationError[]
}

/**
 * Rule 15 monthly filing to BSEC.
 *
 * Shares its factual base with the trustee report deliberately: the same
 * published NAV must not produce two different pictures depending on who is
 * asking. Validation runs at generation rather than at submission, so errors
 * surface while they can still be corrected.
 */
export async function buildBsecReport(
  db: Db,
  navCalculationId: number,
): Promise<BsecMonthlyReport> {
  const base = await buildTrusteeReport(db, navCalculationId)

  const periodTo = base.navDate
  const periodFrom = `${periodTo.slice(0, 7)}-01`

  const subs = await sql<{ total: string }>`
    SELECT COALESCE(SUM(units), 0)::text AS total
    FROM fund_unit_transactions
    WHERE fund_id = ${base.fundId}
      AND transaction_type = 'subscription'
      AND status = 'executed'
      AND transaction_date BETWEEN ${periodFrom} AND ${periodTo}
  `.execute(db)

  const validationErrors: ValidationError[] = []

  if (base.holdings.length === 0) {
    validationErrors.push({
      errorType: 'missing_data',
      severity: 'error',
      message: 'no priced holdings for the reporting period',
    })
  }

  if (base.unitsOutstanding <= 0) {
    validationErrors.push({
      errorType: 'missing_data',
      severity: 'error',
      message: 'units outstanding is zero',
    })
  }

  // The filing must reconcile to the NAV it is built from. A tolerance of one
  // taka absorbs 4dp rounding without hiding a real discrepancy.
  const declared = base.holdings.reduce((sum, h) => sum + h.marketValue, 0)
  if (Math.abs(declared - base.totalAssets) > 1) {
    validationErrors.push({
      errorType: 'mismatch',
      severity: 'error',
      message:
        `holdings sum ${declared.toFixed(2)} does not match reported assets ` +
        `${base.totalAssets.toFixed(2)}`,
    })
  }

  return {
    ...base,
    reportType: 'rule_15_monthly',
    regulator: 'BSEC',
    periodFrom,
    periodTo,
    subscriptionsInPeriod: Number(firstRow(subs, 'the subscription total').total),
    validationErrors,
  }
}
