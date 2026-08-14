import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

const baseEnv = { PORT: '3001', LOG_LEVEL: 'silent' }

describe('GET /health', () => {
  it('reports ok with db unconfigured when DATABASE_URL is absent', async () => {
    const app = await buildApp(loadConfig(baseEnv))
    const res = await app.inject({ method: 'GET', url: '/health' })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ ok: true, db: 'unconfigured' })
    await app.close()
  })

  it('returns a service name and uptime', async () => {
    const app = await buildApp(loadConfig(baseEnv))
    const body = (await app.inject({ method: 'GET', url: '/health' })).json()

    expect(body.service).toBe('custodian-erp-api')
    expect(typeof body.uptime).toBe('number')
    await app.close()
  })
})

describe('loadConfig', () => {
  it('defaults PORT to 3001', () => {
    expect(loadConfig({}).PORT).toBe(3001)
  })

  it('rejects a non-numeric PORT', () => {
    expect(() => loadConfig({ PORT: 'not-a-port' })).toThrow(/PORT/)
  })

  it('rejects a malformed DATABASE_URL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'nonsense' })).toThrow(/DATABASE_URL/)
  })
})
