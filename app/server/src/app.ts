import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyInstance } from 'fastify'
import type { Config } from './config.js'
import { createDb, type Db } from './db/client.js'
import { healthRoutes } from './routes/health.js'

/**
 * Builds the Fastify instance without listening, so tests can drive it through
 * app.inject() rather than a real socket.
 */
export async function buildApp(config: Config): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.LOG_LEVEL },
  })

  const db: Db | null = config.DATABASE_URL ? createDb(config.DATABASE_URL) : null

  await app.register(helmet)
  await app.register(cors, { origin: true })
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' })
  await app.register(healthRoutes, { db })

  app.addHook('onClose', async () => {
    await db?.destroy()
  })

  return app
}
