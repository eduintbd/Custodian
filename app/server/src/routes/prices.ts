import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import type { PriceSource } from '../prices/index.js'
import { captureSnapshot } from '../prices/captureSnapshot.js'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'valuationDate must be YYYY-MM-DD')

const captureBody = z.object({ valuationDate: isoDate })

interface PriceOptions {
  db: Db
  priceSource: PriceSource
}

export const priceRoutes: FastifyPluginAsync<PriceOptions> = async (app, { db, priceSource }) => {
  app.post('/api/prices/capture', async (request, reply) => {
    const user = app.requireRole(request, 'custodian_ops', 'custodian_manager')

    const parsed = captureBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid payload' })
    }

    try {
      return await captureSnapshot(db, priceSource, parsed.data.valuationDate, user.sub)
    } catch (error) {
      // A price source failure must be visible, not silently leave stale prices.
      return reply.code(502).send({ error: (error as Error).message })
    }
  })

  app.get('/api/prices', async (request, reply) => {
    app.requireAuth(request)

    const parsed = isoDate.safeParse((request.query as { valuationDate?: string }).valuationDate)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'valuationDate query parameter is required (YYYY-MM-DD)' })
    }

    const rows = await sql<Record<string, unknown>>`
      SELECT a.ticker, a.asset_name, a.isin, p.close_price, p.source, p.captured_at
      FROM mkt_price_snapshots p
      JOIN cst_assets a ON a.id = p.asset_id
      WHERE p.valuation_date = ${parsed.data}
      ORDER BY a.ticker
    `.execute(db)

    return { valuationDate: parsed.data, source: priceSource.sourceName, prices: rows.rows }
  })
}
