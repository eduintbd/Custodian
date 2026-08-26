import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { sql } from 'kysely'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { createDb } from '../src/db/client.js'

/**
 * Drives the whole golden path over HTTP as the five demo users would.
 *
 * This is the test that matters most: it proves the chain holds together
 * through the API, not merely that each service works in isolation.
 */
let app: FastifyInstance
const tokens = new Map<string, string>()

const VALUATION_DATE = '2026-08-29'
const stamp = Date.now()

async function login(username: string): Promise<string> {
  const cached = tokens.get(username)
  if (cached) return cached

  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password: 'custodian' },
  })
  const token = res.json().token as string
  tokens.set(username, token)
  return token
}

async function as(username: string, method: 'GET' | 'POST', url: string, payload?: unknown) {
  return app.inject({
    method,
    url,
    headers: { authorization: `Bearer ${await login(username)}` },
    ...(payload === undefined ? {} : { payload }),
  })
}

beforeAll(async () => {
  app = await buildApp(loadConfig())

  // The suite publishes a NAV for a fixed date, and a published date cannot be
  // recalculated by design. Clear it so the suite is repeatable rather than
  // passing only on a virgin database.
  const db = createDb(process.env.DATABASE_URL!)
  try {
    await sql`
      DELETE FROM fund_nav_line_items WHERE nav_calculation_id IN
        (SELECT id FROM fund_nav_calculations WHERE nav_date = ${VALUATION_DATE})
    `.execute(db)
    await sql`
      DELETE FROM fund_nav_calculations WHERE nav_date = ${VALUATION_DATE}
    `.execute(db)
  } finally {
    await db.destroy()
  }
})

afterAll(async () => {
  await app.close()
})

describe('golden path over HTTP', () => {
  let ucbFundId: number
  let submissionId: number
  let navId: number

  it('step 0 - the UCB asset manager sees only their own fund', async () => {
    const res = await as('ucb.amc', 'GET', '/api/funds')
    expect(res.statusCode).toBe(200)

    const funds = res.json().funds
    expect(funds).toHaveLength(1)
    ucbFundId = funds[0].id
  })

  it('step 1a - the asset manager submits a holdings statement', async () => {
    const res = await as('ucb.amc', 'POST', '/api/assets/submissions', {
      fundId: ucbFundId,
      fileName: `ucb-holdings-${stamp}.pdf`,
      lines: [
        { ticker: 'GP', quantity: 12000, averageCost: 318.4 },
        { ticker: 'BRACBANK', quantity: 25000, averageCost: 54.9 },
      ],
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('submitted')
    submissionId = res.json().id
  })

  it('step 1b - an asset manager cannot verify their own submission', async () => {
    const lines = await as('ucb.amc', 'GET', `/api/assets/submissions/${submissionId}/lines`)
    const lineId = lines.json().lines[0].id

    const res = await as('ucb.amc', 'POST', `/api/assets/lines/${lineId}/verify`)
    expect(res.statusCode).toBe(403)
  })

  it('step 1c - another asset manager cannot see the submission at all', async () => {
    const res = await as('edge.amc', 'GET', `/api/assets/submissions/${submissionId}/lines`)
    expect(res.statusCode).toBe(404)
  })

  it('step 1d - custodian ops verifies every line', async () => {
    const lines = await as('cust.ops', 'GET', `/api/assets/submissions/${submissionId}/lines`)
    expect(lines.json().lines).toHaveLength(2)

    for (const line of lines.json().lines) {
      const res = await as('cust.ops', 'POST', `/api/assets/lines/${line.id}/verify`)
      expect(res.statusCode).toBe(200)
    }

    const after = await as('cust.ops', 'GET', '/api/assets/submissions')
    const mine = after.json().submissions.find((s: { id: number }) => s.id === submissionId)
    expect(mine.status).toBe('verified')
  })

  it('step 2 - custodian ops captures closing prices', async () => {
    const res = await as('cust.ops', 'POST', '/api/prices/capture', {
      valuationDate: VALUATION_DATE,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().captured).toBeGreaterThan(0)
  })

  it('step 3a - a subscription is refused when KYC is pending', async () => {
    const holder = await as('cust.ops', 'POST', '/api/units/holders', {
      fundId: ucbFundId,
      holderName: `Pending Investor ${stamp}`,
      holderType: 'institutional',
      registryType: 'demat_bo',
      taxId: `TIN-HP-${stamp}`,
      kycStatus: 'pending',
    })

    const res = await as('cust.ops', 'POST', '/api/units/subscribe', {
      holderId: holder.json().id, units: 1000, pricePerUnit: 10,
    })

    expect(res.statusCode).toBe(422)
    expect(res.json().error).toMatch(/KYC status pending/)
  })

  it('step 3b - a verified holder receives units in the demat BO registry', async () => {
    const holder = await as('cust.ops', 'POST', '/api/units/holders', {
      fundId: ucbFundId,
      holderName: `Demat Investor ${stamp}`,
      holderType: 'individual',
      registryType: 'demat_bo',
      taxId: `TIN-HD-${stamp}`,
      kycStatus: 'verified',
    })

    const res = await as('cust.ops', 'POST', '/api/units/subscribe', {
      holderId: holder.json().id, units: 40000, pricePerUnit: 10.5,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().unitsHeld).toBe(40000)
    expect(res.json().certificate).toBeNull()
  })

  it('step 3c - a non-BO holder receives an e-certificate', async () => {
    const holder = await as('cust.ops', 'POST', '/api/units/holders', {
      fundId: ucbFundId,
      holderName: `Certificate Investor ${stamp}`,
      holderType: 'individual',
      registryType: 'e_certificate',
      taxId: `TIN-HC-${stamp}`,
      kycStatus: 'verified',
    })

    const res = await as('cust.ops', 'POST', '/api/units/subscribe', {
      holderId: holder.json().id, units: 5000, pricePerUnit: 10.5,
    })

    expect(res.statusCode).toBe(200)
    const cert = res.json().certificate
    expect(cert).not.toBeNull()
    expect(cert.distinctiveTo - cert.distinctiveFrom + 1).toBe(5000)
  })

  it('step 4a - custodian ops drafts the valuation', async () => {
    const res = await as('cust.ops', 'POST', '/api/nav/run', {
      fundId: ucbFundId,
      valuationDate: VALUATION_DATE,
      liabilities: [
        { lineType: 'management_fee', description: 'Management fee accrual', amount: 25000 },
      ],
    })

    expect(res.statusCode).toBe(200)
    const run = res.json()
    expect(run.status).toBe('draft')
    expect(run.navPerUnit).toBeCloseTo(run.netAssets / run.unitsOutstanding, 5)
    navId = run.id
  })

  it('step 4b - custodian ops cannot approve, lacking the checker role', async () => {
    const res = await as('cust.ops', 'POST', `/api/nav/${navId}/approve`)
    expect(res.statusCode).toBe(403)
  })

  it('step 4c - the manager approves and publishes', async () => {
    expect((await as('cust.mgr', 'POST', `/api/nav/${navId}/approve`)).statusCode).toBe(200)
    expect((await as('cust.mgr', 'POST', `/api/nav/${navId}/publish`)).statusCode).toBe(200)

    const runs = await as('cust.mgr', 'GET', '/api/nav')
    const published = runs.json().runs.find((r: { id: number }) => r.id === navId)
    expect(published.status).toBe('published')
    expect(published.calculated_by_name).toBe('cust.ops')
    expect(published.approved_by_name).toBe('cust.mgr')
  })

  it('step 4d - a published date cannot be recalculated', async () => {
    const res = await as('cust.ops', 'POST', '/api/nav/run', {
      fundId: ucbFundId, valuationDate: VALUATION_DATE,
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toMatch(/already published/)
  })

  it('the NAV line items are visible and sum to total assets', async () => {
    const lines = await as('cust.mgr', 'GET', `/api/nav/${navId}/lines`)
    const items = lines.json().lines

    const holdingTotal = items
      .filter((l: { line_type: string }) => l.line_type === 'holding_valuation')
      .reduce((sum: number, l: { amount: string }) => sum + Number(l.amount), 0)

    const runs = await as('cust.mgr', 'GET', '/api/nav')
    const run = runs.json().runs.find((r: { id: number }) => r.id === navId)

    expect(holdingTotal).toBeCloseTo(Number(run.total_assets), 2)
  })

  it('the trustee sees the published NAV for its own funds only', async () => {
    const res = await as('trustee.sl', 'GET', '/api/nav')
    expect(res.statusCode).toBe(200)
    const trusteeNames = res.json().runs.map((r: { trustee_name: string }) => r.trustee_name)
    expect(trusteeNames.every((n: string) => n === 'Sandhani Life Insurance')).toBe(true)
  })

  it('the trustee cannot run a valuation', async () => {
    const res = await as('trustee.sl', 'POST', '/api/nav/run', {
      fundId: ucbFundId, valuationDate: '2026-08-30',
    })
    expect(res.statusCode).toBe(403)
  })
})
