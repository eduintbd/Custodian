import type { PriceSource, Quote } from './PriceSource.js'

/**
 * Fixture prices, used until dse-portal credentials are available.
 * Values are plausible DSE closes in BDT, not live market data.
 *
 * Equities are priced per share. Fixed income is quoted as a clean price per
 * 100 of face value, the Bangladesh market convention, so a holding is carried
 * as units of 100 face. Clean means accrued interest is excluded — accruals
 * are deferred, and the NAV screen says so rather than implying otherwise.
 */
const FIXTURES: Record<string, number> = {
  // Equities
  GP: 331.5,
  SQURPHARMA: 214.8,
  BRACBANK: 58.4,
  BATBC: 402.1,

  // Government securities
  TB91: 98.85,
  TB182: 97.4,
  TB364: 94.9,
  BGTB2Y: 99.15,
  BGTB5Y: 98.3,
  TB10Y: 98.75,
  BGTB15Y: 96.8,
  BGIIS: 100.4,

  // Corporate bonds and sukuk
  BBSUB2: 101.2,
  CITYPB: 97.65,
  IPDCZCB: 88.3,
  UPGDCB: 100.75,
  BEXGSUK: 92.15,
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
