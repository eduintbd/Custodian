import type { FastifyPluginAsync } from 'fastify'
import { pingDb, type Db } from '../db/client.js'

export type DbStatus = 'up' | 'down' | 'unconfigured'

interface HealthOptions {
  db: Db | null
}

/**
 * Liveness endpoint.
 *
 * Always 200 when the process is serving. The database is reported as a field
 * rather than folded into the status code, so an unreachable database is
 * distinguishable from a dead server.
 */
export const healthRoutes: FastifyPluginAsync<HealthOptions> = async (app, { db }) => {
  app.get('/health', async () => {
    const dbStatus: DbStatus = db === null ? 'unconfigured' : (await pingDb(db)) ? 'up' : 'down'

    return {
      ok: true,
      service: 'custodian-erp-api',
      db: dbStatus,
      uptime: Math.round(process.uptime()),
    }
  })
}
