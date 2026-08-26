import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { PriceSource, Quote } from './PriceSource.js'

/**
 * Reads latest closes from the dse-portal Supabase project.
 *
 * Read-only by contract: the Custodian system never writes to dse-portal.
 * The table and column names are constructor parameters because the portal
 * schema is not under this repository's control and may not match these
 * defaults — confirm them before switching PRICE_SOURCE to dse_portal.
 */
export class DsePortalPriceSource implements PriceSource {
  readonly sourceName = 'dse_portal' as const
  private readonly client: SupabaseClient

  constructor(
    url: string,
    key: string,
    private readonly table = 'latest_prices',
    private readonly tickerColumn = 'trading_code',
    private readonly priceColumn = 'close_price',
  ) {
    this.client = createClient(url, key, { auth: { persistSession: false } })
  }

  async latestCloses(tickers: string[]): Promise<Quote[]> {
    // .returns<T>() overrides the inferred row type: the column list is built
    // from constructor parameters, so Supabase's literal-type parser cannot
    // resolve it and would otherwise infer a ParserError.
    const { data, error } = await this.client
      .from(this.table)
      .select(`${this.tickerColumn}, ${this.priceColumn}`)
      .in(this.tickerColumn, tickers)
      .returns<Record<string, unknown>[]>()

    if (error) {
      throw new Error(`dse-portal price fetch failed: ${error.message}`)
    }

    return (data ?? [])
      .map((row: Record<string, unknown>) => ({
        ticker: String(row[this.tickerColumn]),
        closePrice: Number(row[this.priceColumn]),
      }))
      // A non-numeric or non-positive close is bad data, not a zero price.
      .filter((q) => Number.isFinite(q.closePrice) && q.closePrice > 0)
  }
}
