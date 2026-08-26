import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { sql } from 'kysely'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { createDb } from '../src/db/client.js'

let app: FastifyInstance
const tokens = new Map<string, string>()

const VALUATION_DATE = '2026-08-31'
let ucbFundId: number
let publishedNavId: number
let draftNavId: number

async function login(username: string): Promise<string> {
  const cached = tokens.get(username)
  if (cached) return cached
  const res = await app.inject({
    method: 'POST', url: '/api/auth/login',
    payload: { username, password: 'custodian' },
  })
  const token = res.json().token as string
  tokens.set(username, token)
  return token
}

async function as(username: string, method: 'GET' | 'POST', url: string, payload?: unknown) {
  return app.inject({
    method, url,
    headers: { authorization: `Bearer ${await login(username)}` },
    ...(payload === undefined ? {} : { payload }),
  })
}

beforeAll(async () => {
  app = await buildApp(loadConfig())

  // Teardown order matters: reg_trustee_reports pins its nav_calculation_id
  // with ON DELETE RESTRICT, precisely so a published NAV cannot be deleted
  // out from under a report that certifies it. Reports go first.
  const db = createDb(process.env.DATABASE_URL!)
  try {
    // One statement per table, child before parent. Report runs are matched by
    // reporting period, which covers both the trustee reports (locked to a NAV)
    // and the BSEC filings (which are not).
    const dates = [VALUATION_DATE, '2026-09-01']

    await sql`
      DELETE FROM reg_submissions
      WHERE report_run_id IN (
        SELECT id FROM reg_report_runs WHERE report_period_to = ANY(${dates}))
    `.execute(db)

    await sql`
      DELETE FROM reg_report_validation_errors
      WHERE report_run_id IN (
        SELECT id FROM reg_report_runs WHERE report_period_to = ANY(${dates}))
    `.execute(db)

    await sql`
      DELETE FROM reg_trustee_reports
      WHERE report_run_id IN (
        SELECT id FROM reg_report_runs WHERE report_period_to = ANY(${dates}))
    `.execute(db)

    await sql`
      DELETE FROM reg_report_runs WHERE report_period_to = ANY(${dates})
    `.execute(db)

    await sql`
      DELETE FROM fund_nav_line_items WHERE nav_calculation_id IN (
        SELECT id FROM fund_nav_calculations WHERE nav_date = ANY(${dates}))
    `.execute(db)

    await sql`DELETE FROM fund_nav_calculations WHERE nav_date = ANY(${dates})`.execute(db)
  } finally {
    await db.destroy()
  }

  // By code, not funds[0]: the list is ordered by asset manager name, so the
  // first entry is Edge, and these assertions are about the UCB fund.
  const funds = (await as('cust.ops', 'GET', '/api/funds')).json().funds
  const ucb = funds.find((f: { fund_code: string }) => f.fund_code === 'UCBBGF')
  if (!ucb) throw new Error('UCBBGF fund is missing; run the seed')
  ucbFundId = ucb.id

  await as('cust.ops', 'POST', '/api/prices/capture', { valuationDate: VALUATION_DATE })
  await as('cust.ops', 'POST', '/api/prices/capture', { valuationDate: '2026-09-01' })

  const run = await as('cust.ops', 'POST', '/api/nav/run', {
    fundId: ucbFundId, valuationDate: VALUATION_DATE,
    liabilities: [{ lineType: 'management_fee', description: 'Management fee', amount: 12000 }],
  })
  if (run.statusCode !== 200) {
    throw new Error(`NAV setup failed (${run.statusCode}): ${run.body}`)
  }
  publishedNavId = run.json().id

  await as('cust.mgr', 'POST', `/api/nav/${publishedNavId}/approve`)
  await as('cust.mgr', 'POST', `/api/nav/${publishedNavId}/publish`)

  const draft = await as('cust.ops', 'POST', '/api/nav/run', {
    fundId: ucbFundId, valuationDate: '2026-09-01',
  })
  if (draft.statusCode !== 200) {
    throw new Error(`draft NAV setup failed (${draft.statusCode}): ${draft.body}`)
  }
  draftNavId = draft.json().id
})

afterAll(async () => {
  await app.close()
})

describe('compliance reporting', () => {
  it('refuses to report a NAV that is not published', async () => {
    const res = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: draftNavId, destination: 'trustee',
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toMatch(/only a published NAV/)
  })

  it('an asset manager cannot generate a regulatory filing', async () => {
    const res = await as('ucb.amc', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'bsec',
    })
    expect(res.statusCode).toBe(403)
  })

  it('builds a trustee report naming the trustee, fund and custodian', async () => {
    const res = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'trustee',
    })

    expect(res.statusCode).toBe(200)
    const p = res.json().payload
    expect(p.trusteeName).toBe('Sandhani Life Insurance')
    expect(p.custodianName).toBe('BRAC Bank PLC')
    expect(p.amcName).toBe('UCB Asset Management')
    expect(p.navPerUnit).toBeGreaterThan(0)
    expect(p.holdings.length).toBeGreaterThan(0)
  })

  it('holding market values sum to the reported total assets', async () => {
    const res = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'trustee',
    })

    const p = res.json().payload
    const sum = p.holdings.reduce(
      (acc: number, h: { marketValue: number }) => acc + h.marketValue, 0)
    expect(sum).toBeCloseTo(p.totalAssets, 2)
  })

  it('splits units between the demat and certificate registries', async () => {
    const res = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'trustee',
    })

    const p = res.json().payload
    expect(p.dematUnits + p.certificateUnits).toBeCloseTo(p.unitsOutstanding, 2)
  })

  it('builds a clean BSEC Rule 15 filing with no validation errors', async () => {
    const res = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'bsec',
    })

    expect(res.statusCode).toBe(200)
    const p = res.json().payload
    expect(p.reportType).toBe('rule_15_monthly')
    expect(p.regulator).toBe('BSEC')
    expect(p.validationErrors).toEqual([])
  })

  it('the trustee and BSEC reports agree on the same NAV', async () => {
    const t = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'trustee',
    })
    const b = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'bsec',
    })

    expect(b.json().payload.navPerUnit).toBe(t.json().payload.navPerUnit)
    expect(b.json().payload.netAssets).toBe(t.json().payload.netAssets)
  })

  it('records the submission with a reference', async () => {
    const gen = await as('compliance', 'POST', '/api/reports/generate', {
      navCalculationId: publishedNavId, destination: 'bsec',
    })
    const runId = gen.json().reportRunId

    const res = await as('compliance', 'POST', `/api/reports/${runId}/submit`, {
      submittedTo: 'bsec',
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().submissionReference).toMatch(/^SUB-\d+-BSEC$/)

    const list = await as('compliance', 'GET', '/api/reports')
    const mine = list.json().reports.find((r: { id: number }) => r.id === runId)
    expect(mine.status).toBe('submitted')
  })
})
