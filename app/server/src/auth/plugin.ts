import fp from 'fastify-plugin'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { verifySession, type SessionClaims } from './jwt.js'

declare module 'fastify' {
  interface FastifyRequest {
    user?: SessionClaims
  }
  interface FastifyInstance {
    // These return the claims rather than using `asserts`: an assertion
    // signature requires an explicitly annotated call target, which a Fastify
    // plugin's inferred `app` parameter is not (TS2775).
    requireAuth(request: FastifyRequest): SessionClaims
    requireRole(request: FastifyRequest, ...roles: string[]): SessionClaims
  }
}

/** Thrown with a statusCode Fastify turns into the right HTTP response. */
function httpError(message: string, statusCode: number): Error {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = statusCode
  return error
}

const plugin: FastifyPluginAsync<{ jwtSecret: string }> = async (app, { jwtSecret }) => {
  app.addHook('onRequest', async (request) => {
    const header = request.headers.authorization
    if (!header?.startsWith('Bearer ')) return
    try {
      request.user = verifySession(header.slice(7), jwtSecret)
    } catch {
      // Leave request.user undefined; requireAuth turns that into a 401.
      // An invalid token is indistinguishable from no token by design.
    }
  })

  app.decorate('requireAuth', (request: FastifyRequest): SessionClaims => {
    if (!request.user) throw httpError('authentication required', 401)
    return request.user
  })

  app.decorate('requireRole', (request: FastifyRequest, ...roles: string[]): SessionClaims => {
    if (!request.user) throw httpError('authentication required', 401)
    if (!roles.some((r) => request.user!.roles.includes(r))) {
      throw httpError(`requires one of: ${roles.join(', ')}`, 403)
    }
    return request.user
  })
}

export const authPlugin = fp(plugin)
