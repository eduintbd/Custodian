export interface PricedHolding {
  assetId: number
  ticker: string
  quantity: number
  closePrice: number | null
  /** Issuer-based class, surfaced in the line item so the mix is visible. */
  assetClass?: string
}

/** Human labels for the asset_class values in cst_assets. */
const CLASS_LABELS: Record<string, string> = {
  equity: 'Equity',
  govt_security: 'Govt security',
  corporate_bond: 'Corporate bond',
  mutual_fund: 'Mutual fund',
  other: 'Other',
}

export type LiabilityType = 'payable' | 'expense_provision' | 'management_fee'

export interface Liability {
  lineType: LiabilityType
  description: string
  amount: number
}

export interface NavLineItem {
  lineType: 'holding_valuation' | LiabilityType
  description: string
  amount: number
}

export interface NavInput {
  holdings: PricedHolding[]
  liabilities: Liability[]
  unitsOutstanding: number
}

export interface NavResult {
  totalAssets: number
  totalLiabilities: number
  netAssets: number
  navPerUnit: number
  lineItems: NavLineItem[]
}

/**
 * Raised when a held asset has no price for the valuation date.
 *
 * Valuing an unpriced holding at zero would understate NAV silently, which is
 * the worst possible failure for a custodian. The run stops and names them.
 */
export class UnpricedAssetError extends Error {
  constructor(readonly tickers: string[]) {
    super(`cannot value: no price for ${tickers.join(', ')}`)
    this.name = 'UnpricedAssetError'
  }
}

/** Money to 4dp, matching NUMERIC(18,4) in the schema. */
function money(value: number): number {
  return Math.round(value * 1e4) / 1e4
}

/** Per-unit prices to 6dp, matching NUMERIC(18,6). */
function perUnit(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Computes NAV from priced holdings and liabilities.
 *
 * Deliberately simple by design: closing price only, no accruals and no
 * expense amortisation. Everything it does not model is a liability the
 * caller passes in explicitly, so nothing is hidden inside this function.
 */
export function calculateNav(input: NavInput): NavResult {
  const unpriced = input.holdings
    .filter((h) => h.closePrice === null)
    .map((h) => h.ticker)

  if (unpriced.length > 0) {
    throw new UnpricedAssetError(unpriced)
  }

  if (input.unitsOutstanding <= 0) {
    throw new Error(
      `cannot compute NAV per unit: units outstanding is zero or negative (${input.unitsOutstanding})`,
    )
  }

  const lineItems: NavLineItem[] = input.holdings.map((h) => {
    const label = h.assetClass ? CLASS_LABELS[h.assetClass] ?? h.assetClass : null
    return {
      lineType: 'holding_valuation' as const,
      description: label
        ? `${label} · ${h.ticker} — ${h.quantity.toLocaleString('en-US')} @ ${h.closePrice}`
        : `${h.ticker} — ${h.quantity.toLocaleString('en-US')} @ ${h.closePrice}`,
      amount: money(h.quantity * h.closePrice!),
    }
  })

  const totalAssets = money(lineItems.reduce((sum, l) => sum + l.amount, 0))
  const totalLiabilities = money(input.liabilities.reduce((sum, l) => sum + l.amount, 0))
  const netAssets = money(totalAssets - totalLiabilities)

  for (const liability of input.liabilities) {
    lineItems.push({
      lineType: liability.lineType,
      description: liability.description,
      amount: money(liability.amount),
    })
  }

  return {
    totalAssets,
    totalLiabilities,
    netAssets,
    navPerUnit: perUnit(netAssets / input.unitsOutstanding),
    lineItems,
  }
}
