import type { PriceSource, Quote } from './PriceSource.js'

/**
 * Fixture prices, used until dse-portal credentials are available.
 * Values are plausible DSE closes in BDT, not live market data.
 */
const FIXTURES: Record<string, number> = {
  GP: 331.5,
  SQURPHARMA: 214.8,
  BRACBANK: 58.4,
  BATBC: 402.1,
  TB10Y: 98.75,
}

export class SeededPriceSource implements PriceSource {
  readonly sourceName = 'seed' as const

  async latestCloses(tickers: string[]): Promise<Quote[]> {
    // flatMap rather than filter+map: filter does not narrow the index access,
    // so FIXTURES[t] would stay number | undefined.
    return tickers.flatMap((ticker) => {
      const closePrice = FIXTURES[ticker]
      return closePrice === undefined ? [] : [{ ticker, closePrice }]
    })
  }
}
