import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import type { PriceSource } from './PriceSource.js'

export interface CaptureResult {
  captured: number
  unpriced: string[]
  source: string
}

/**
 * Snapshots closing prices for a valuation date.
 *
 * Re-capturing the same date overwrites the price but keeps one row per
 * (date, asset), so a correction is possible without leaving two competing
 * prices for the same day.
 *
 * Assets the source cannot price are reported, not skipped silently — an
 * unpriced holding will later stop the NAV run, and the custodian needs to
 * know that before they get there.
 */
export async function captureSnapshot(
  db: Db,
  source: PriceSource,
  valuationDate: string,
  capturedBy: number,
): Promise<CaptureResult> {
  const assets = await sql<{ id: number; ticker: string }>`
    SELECT id, ticker FROM cst_assets
    WHERE is_active = TRUE AND ticker IS NOT NULL
  `.execute(db)

  const quotes = await source.latestCloses(assets.rows.map((a) => a.ticker))
  const byTicker = new Map(quotes.map((q) => [q.ticker, q.closePrice]))

  const unpriced: string[] = []
  let captured = 0

  for (const asset of assets.rows) {
    const price = byTicker.get(asset.ticker)
    if (price === undefined) {
      unpriced.push(asset.ticker)
      continue
    }

    await sql`
      INSERT INTO mkt_price_snapshots
        (valuation_date, asset_id, close_price, source, captured_by)
      VALUES
        (${valuationDate}, ${Number(asset.id)}, ${price}, ${source.sourceName}, ${capturedBy})
      ON CONFLICT (valuation_date, asset_id)
      DO UPDATE SET close_price = EXCLUDED.close_price,
                    source      = EXCLUDED.source,
                    captured_at = NOW()
    `.execute(db)

    captured += 1
  }

  return { captured, unpriced, source: source.sourceName }
}
