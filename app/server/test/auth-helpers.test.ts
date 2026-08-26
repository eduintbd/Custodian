import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../src/auth/password.js'
import { signSession, verifySession, type SessionClaims } from '../src/auth/jwt.js'
import { createPriceSource } from '../src/prices/index.js'
import { loadConfig } from '../src/config.js'

const SECRET = 'test-secret-at-least-16-chars'

const claims: SessionClaims = {
  sub: 42,
  username: 'cust.ops',
  roles: ['custodian_ops'],
  scopeType: 'custodian',
  scopeEntityId: null,
}

describe('password hashing', () => {
  it('verifies a correct password', async () => {
    const hash = await hashPassword('custodian')
    expect(await verifyPassword('custodian', hash)).toBe(true)
  })

  it('rejects an incorrect password', async () => {
    const hash = await hashPassword('custodian')
    expect(await verifyPassword('wrong', hash)).toBe(false)
  })

  it('produces a different hash each time for the same password', async () => {
    expect(await hashPassword('custodian')).not.toBe(await hashPassword('custodian'))
  })
})

describe('session tokens', () => {
  it('round-trips the claims including scope', () => {
    const decoded = verifySession(signSession(claims, SECRET), SECRET)
    expect(decoded.sub).toBe(42)
    expect(decoded.roles).toEqual(['custodian_ops'])
    expect(decoded.scopeType).toBe('custodian')
    expect(decoded.scopeEntityId).toBeNull()
  })

  it('rejects a token signed with a different secret', () => {
    const token = signSession(claims, SECRET)
    expect(() => verifySession(token, 'another-secret-16-chars')).toThrow()
  })

  it('rejects a tampered token', () => {
    const token = signSession(claims, SECRET)
    const tampered = `${token.slice(0, -4)}AAAA`
    expect(() => verifySession(tampered, SECRET)).toThrow()
  })
})

describe('price source selection', () => {
  it('defaults to the seeded adapter', () => {
    const config = loadConfig({})
    expect(createPriceSource(config).sourceName).toBe('seed')
  })

  it('refuses dse_portal without credentials rather than falling back to fixtures', () => {
    const config = loadConfig({ PRICE_SOURCE: 'dse_portal' })
    expect(() => createPriceSource(config)).toThrow(/requires DSE_PORTAL_URL/)
  })

  it('builds the dse-portal adapter when credentials are present', () => {
    const config = loadConfig({
      PRICE_SOURCE: 'dse_portal',
      DSE_PORTAL_URL: 'https://example.supabase.co',
      DSE_PORTAL_KEY: 'test-key',
    })
    expect(createPriceSource(config).sourceName).toBe('dse_portal')
  })
})
