/**
 * Generates NAV history for the demo through the real API, so every run has a
 * genuine maker, checker and audit trail rather than being written directly.
 *
 * Leaves the most recent date as a draft for one fund, so the demo has an
 * approve-and-publish step to perform live.
 */
const BASE = 'http://localhost:3001'

const tokens = new Map()

async function login(username) {
  if (tokens.has(username)) return tokens.get(username)
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'custodian' }),
  })
  if (!res.ok) throw new Error(`login ${username} failed: ${res.status}`)
  const { token } = await res.json()
  tokens.set(username, token)
  return token
}

async function call(username, method, path, body) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${await login(username)}`,
    },
    // POST always carries a body, even an empty object: a POST with
    // Content-Type application/json and no body is rejected by the default
    // Fastify parser. GET must not have one at all.
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  })
  const text = await res.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = text
  }
  return { status: res.status, body: parsed }
}

const DATES = ['2026-08-20', '2026-08-24', '2026-08-25', '2026-08-26']

// Management fee accrues roughly 2% a year on net assets; the demo uses a flat
// per-fund figure rather than modelling the accrual, which is deferred.
const LIABILITIES = [
  { lineType: 'management_fee', description: 'Management fee accrual', amount: 425000 },
  { lineType: 'expense_provision', description: 'Custodian, trustee and audit fees', amount: 138000 },
]

const funds = (await call('cust.ops', 'GET', '/funds')).body.funds
console.log(`${funds.length} funds in scope`)

// Snapshots for the historical dates are expected to exist already, drifted by
// supabase/demo-price-history.sql. The seeded source returns one fixed close
// per instrument, so capturing every date would value them identically and a
// NAV series that never moves is not worth showing. Only the newest date is
// captured live here, which is also what the demo does on stage.
for (const [index, date] of DATES.entries()) {
  if (index === DATES.length - 1) {
    const cap = await call('cust.ops', 'POST', '/prices/capture', { valuationDate: date })
    console.log(`\n${date}: captured ${cap.body.captured} price(s), unpriced ${JSON.stringify(cap.body.unpriced)}`)
  } else {
    console.log(`\n${date}: using drifted historical snapshot`)
  }

  for (const fund of funds) {
    const run = await call('cust.ops', 'POST', '/nav/run', {
      fundId: fund.id,
      valuationDate: date,
      liabilities: LIABILITIES,
    })

    if (run.status !== 200) {
      console.log(`  ${fund.fund_code}: SKIPPED ${run.status} ${JSON.stringify(run.body).slice(0, 120)}`)
      continue
    }

    const { id, netAssets, navPerUnit, unitsOutstanding } = run.body

    // Leave the newest date as a draft for the UCB fund: the demo approves and
    // publishes it live, which is the maker-checker moment.
    const leaveAsDraft = date === DATES[DATES.length - 1] && fund.fund_code === 'UCBBGF'

    let outcome = 'left as DRAFT'
    if (!leaveAsDraft) {
      // Verify each step rather than assuming: an earlier version reported
      // "published" for runs that were still drafts, because these calls were
      // failing silently.
      const approved = await call('cust.mgr', 'POST', `/nav/${id}/approve`)
      if (approved.status !== 200) {
        outcome = `APPROVE FAILED ${approved.status} ${JSON.stringify(approved.body).slice(0, 80)}`
      } else {
        const published = await call('cust.mgr', 'POST', `/nav/${id}/publish`)
        outcome = published.status === 200
          ? 'published'
          : `PUBLISH FAILED ${published.status} ${JSON.stringify(published.body).slice(0, 80)}`
      }
    }

    console.log(
      `  ${fund.fund_code.padEnd(7)} net ${Math.round(netAssets).toLocaleString().padStart(14)}` +
      `  units ${Math.round(unitsOutstanding).toLocaleString().padStart(11)}` +
      `  NAV ${navPerUnit.toFixed(4).padStart(9)}` +
      `  ${outcome}`,
    )
  }
}

console.log('\ndone')
