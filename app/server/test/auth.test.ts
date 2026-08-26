import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

let app: FastifyInstance

beforeAll(async () => {
  app = await buildApp(loadConfig())
})

afterAll(async () => {
  await app.close()
})

describe('POST /api/auth/login', () => {
  it('returns a token and the user scope for valid credentials', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'cust.ops', password: 'custodian' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.token).toBeTypeOf('string')
    expect(body.user.username).toBe('cust.ops')
    expect(body.user.roles).toContain('custodian_ops')
    expect(body.user.scope).toEqual({ type: 'custodian', entityId: null })
  })

  it('carries the AMC entity id for an asset manager', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'ucb.amc', password: 'custodian' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.user.roles).toContain('asset_manager')
    expect(body.user.scope.type).toBe('amc')
    expect(body.user.scope.entityId).toBeTypeOf('number')
  })

  it('rejects a wrong password with 401 and no token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'cust.ops', password: 'wrong' },
    })

    expect(res.statusCode).toBe(401)
    expect(res.json().token).toBeUndefined()
  })

  it('rejects an unknown user with 401, not 404, so the response does not reveal which usernames exist', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'nobody', password: 'custodian' },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects a malformed payload with 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'cust.ops' },
    })
    expect(res.statusCode).toBe(400)
  })
})

describe('GET /api/funds scoping', () => {
  async function tokenFor(username: string): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password: 'custodian' },
    })
    return res.json().token
  }

  it('requires authentication', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/funds' })
    expect(res.statusCode).toBe(401)
  })

  it('gives the custodian all four funds', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/funds',
      headers: { authorization: `Bearer ${await tokenFor('cust.ops')}` },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().funds).toHaveLength(4)
  })

  it('gives a UCB asset manager only the UCB fund', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/funds',
      headers: { authorization: `Bearer ${await tokenFor('ucb.amc')}` },
    })
    const funds = res.json().funds
    expect(funds).toHaveLength(1)
    expect(funds[0].amc_name).toBe('UCB Asset Management')
  })

  it('does not leak one asset manager fund to another', async () => {
    const ucb = await app.inject({
      method: 'GET', url: '/api/funds',
      headers: { authorization: `Bearer ${await tokenFor('ucb.amc')}` },
    })
    const edge = await app.inject({
      method: 'GET', url: '/api/funds',
      headers: { authorization: `Bearer ${await tokenFor('edge.amc')}` },
    })

    const ucbIds = ucb.json().funds.map((f: { id: number }) => f.id)
    const edgeIds = edge.json().funds.map((f: { id: number }) => f.id)
    expect(ucbIds.some((id: number) => edgeIds.includes(id))).toBe(false)
  })

  it('gives the Sandhani Life trustee both of its funds', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/funds',
      headers: { authorization: `Bearer ${await tokenFor('trustee.sl')}` },
    })
    const funds = res.json().funds
    expect(funds).toHaveLength(2)
    expect(funds.every((f: { trustee_name: string }) => f.trustee_name === 'Sandhani Life Insurance')).toBe(true)
  })
})
