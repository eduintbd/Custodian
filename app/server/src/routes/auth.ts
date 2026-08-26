import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { signSession } from '../auth/jwt.js'
import { verifyPassword } from '../auth/password.js'
import { visibleFundIds } from '../scope/fundScope.js'

const loginBody = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
})

interface AuthOptions {
  db: Db
  jwtSecret: string
}

interface UserRow {
  id: number
  username: string
  password_hash: string
  roles: string[] | null
  scope_type: 'amc' | 'trustee' | 'custodian' | null
  entity_id: number | null
}

export const authRoutes: FastifyPluginAsync<AuthOptions> = async (app, { db, jwtSecret }) => {
  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'username and password are required' })
    }

    const { username, password } = parsed.data

    const result = await sql<UserRow>`
      SELECT u.id, u.username, u.password_hash,
             ARRAY_REMOVE(ARRAY_AGG(DISTINCT r.name), NULL) AS roles,
             MAX(s.scope_type) AS scope_type,
             MAX(s.entity_id)  AS entity_id
      FROM core_users u
      LEFT JOIN core_user_roles ur ON ur.user_id = u.id
      LEFT JOIN core_roles r       ON r.id = ur.role_id
      LEFT JOIN core_user_scopes s ON s.user_id = u.id
      WHERE u.username = ${username} AND u.is_active = TRUE
      GROUP BY u.id
    `.execute(db)

    const user = result.rows[0]

    // Identical response for unknown user and wrong password: the API must not
    // reveal which usernames exist.
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return reply.code(401).send({ error: 'invalid credentials' })
    }

    const roles = user.roles ?? []
    const scopeType = user.scope_type ?? 'custodian'
    const entityId = user.entity_id === null ? null : Number(user.entity_id)

    const token = signSession(
      { sub: Number(user.id), username: user.username, roles, scopeType, scopeEntityId: entityId },
      jwtSecret,
    )

    return {
      token,
      user: {
        id: Number(user.id),
        username: user.username,
        roles,
        scope: { type: scopeType, entityId },
      },
    }
  })

  /** Funds visible to the caller, grouped client-side by asset manager. */
  app.get('/api/funds', async (request) => {
    const user = app.requireAuth(request)

    const allowed = await visibleFundIds(db, user)
    if (allowed.length === 0) return { funds: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT f.id, f.fund_code, f.fund_name, f.fund_type, f.status,
             a.name AS amc_name, t.name AS trustee_name,
             f.custody_account_id
      FROM fund_funds f
      JOIN fund_amcs a     ON a.id = f.amc_id
      JOIN fund_trustees t ON t.id = f.trustee_id
      WHERE f.id = ANY(${allowed})
      ORDER BY a.name, f.fund_name
    `.execute(db)

    return { funds: rows.rows }
  })

  /** Current session, so the client can restore state after a reload. */
  app.get('/api/auth/me', async (request) => {
    const { sub, username, roles, scopeType, scopeEntityId } = app.requireAuth(request)
    return { id: sub, username, roles, scope: { type: scopeType, entityId: scopeEntityId } }
  })
}
