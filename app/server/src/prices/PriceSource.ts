export interface Quote {
  ticker: string
  closePrice: number
}

/**
 * A source of closing prices.
 *
 * The dse-portal project holds latest close only, so this interface
 * deliberately offers no historical lookup. Reproducibility comes from
 * snapshotting into mkt_price_snapshots, not from querying the source again.
 */
export interface PriceSource {
  readonly sourceName: 'dse_portal' | 'seed' | 'manual'
  latestCloses(tickers: string[]): Promise<Quote[]>
}
