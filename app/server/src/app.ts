import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyInstance } from 'fastify'
import type { Config } from './config.js'
import { authPlugin } from './auth/plugin.js'
import { createDb, type Db } from './db/client.js'
import { createPriceSource } from './prices/index.js'
import { assetRoutes } from './routes/assets.js'
import { authRoutes } from './routes/auth.js'
import { fundCustodyRoutes } from './routes/fundCustody.js'
import { healthRoutes } from './routes/health.js'
import { navRoutes } from './routes/nav.js'
import { priceRoutes } from './routes/prices.js'
import { reportRoutes } from './routes/reports.js'
import { unitRoutes } from './routes/units.js'

/**
 * Builds the Fastify instance without listening, so tests can drive it through
 * app.inject() rather than a real socket.
 */
export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.LOG_LEVEL },
  })

  const db: Db | null = config.DATABASE_URL ? createDb(config.DATABASE_URL) : null

  // Action endpoints such as /nav/:id/approve carry no payload. Fastify's
  // default JSON parser rejects an empty body with FST_ERR_CTP_EMPTY_JSON_BODY,
  // which is a confusing 400 for a request that is perfectly well formed.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (_request, body: string, done) => {
      if (body === '' || body.trim() === '') return done(null, {})
      try {
        done(null, JSON.parse(body))
      } catch (error) {
        done(error as Error, undefined)
      }
    },
  )

  await app.register(helmet)
  await app.register(cors, { origin: true })
  // Generous in dev: the demo drives many requests in quick succession and a
  // rate-limit rejection mid-presentation would look like a defect.
  await app.register(rateLimit, { max: 1000, timeWindow: '1 minute' })
  await app.register(authPlugin, { jwtSecret: config.JWT_SECRET })
  await app.register(healthRoutes, { db })

  if (db) {
    const priceSource = createPriceSource(config)
    app.log.info(`price source: ${priceSource.sourceName}`)

    await app.register(authRoutes, { db, jwtSecret: config.JWT_SECRET })
    await app.register(assetRoutes, { db })
    await app.register(priceRoutes, { db, priceSource })
    await app.register(unitRoutes, { db })
    await app.register(navRoutes, { db })
    await app.register(reportRoutes, { db })
    await app.register(fundCustodyRoutes, { db })
  } else {
    app.log.warn('DATABASE_URL is not set - only /health is available')
  }

  app.addHook('onClose', async () => {
    await db?.destroy()
  })

  return app
}
