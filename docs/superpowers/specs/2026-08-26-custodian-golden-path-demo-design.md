# Custodian ERP — Golden-Path Demo Design

**Date:** 2026-08-26
**Status:** Approved
**Deadline:** BRAC Bank PLC presentation, 30 August 2026 (4 days)

## Purpose

Turn the Custodian ERP from a static presentation shell into a working demonstration
in which four core models — Asset Registry, Unit Registry, Accounting/NAV, and
Compliance — are wired into a single operational chain. Every figure shown in the
final report must trace back to a document uploaded at the start of the chain.

## Context

### What exists today

The repository holds three assets and one illusion.

- **A 102-table PostgreSQL schema** (`supabase/migrations/`, V001–V017). Genuinely
  rich: `gl_*` double-entry ledger, `cst_*` custody with an immutable holding
  movement ledger, `fund_*` including `fund_nav_calculations` and
  `fund_nav_line_items`, `reg_*` reporting, `aml_*` KYC.
- **A minimal Fastify server** (`app/server/`) serving exactly one route,
  `GET /health`. `src/db/types.ts` is an empty `interface Database {}` stub, so no
  table is type-known to the server.
- **A styled React shell** (`app/web/`) with eight modules, a hand-written CSS
  design system, and a sidebar.

The illusion is the data. `app/web/src/data/modules.ts` is 512 lines of hardcoded
rows. The only `fetch()` in the application is a login call that falls back to
hardcoded users. NAV exists as seven literal table rows. Unit registry and asset
registry do not exist even as screens.

### Regulatory frame

Two instruments govern the demo, per `proposals/brac-bank-custodian-erp-proposal.md`:

- **SEC (Securities Custodial Services) Rules, 2003** (as amended) — Rules 12, 14, 15.
- **BSEC (Mutual Fund) Rules, 2025**, gazetted 12 November 2025.

The 2025 Rules moved fund cash control to the custodian and, critically, required
**structural separation of custodian and trustee** for the same fund. That
separation is an obligation a system can enforce and visibly demonstrate, and it is
the reason a custodian needs software rather than a spreadsheet. It is built into
this design as an enforced database constraint.

## Decisions taken

| Decision | Choice | Rationale |
|---|---|---|
| Demo depth | Real math **and** real workflow | A typed-in NAV collapses under the first question from a custodian audience |
| Scope shape | Golden-path vertical, not four modules | Four days. One traceable chain beats four shallow module click-throughs |
| Price source | `dse-portal` Supabase project, latest close only | Real DSE closes, no live-scrape risk during the presentation |
| Price handling | Snapshot into Custodian DB at capture | Portal holds latest close only; a NAV must be reproducible from data we own |
| Fund cast | Four AMCs, one fund each, two trustees | Funds are organised asset-manager-wise; two funds per trustee lets a trustee report span a portfolio rather than a single fund |
| Fund organisation | Every fund view is scoped by asset manager | A custodian serves many AMCs; an AMC must never see another AMC's funds |

### Explicitly deferred

Redemptions and switches; corporate actions; accruals and expense amortisation;
reconciliation; settlement; multi-currency; demat/remat conversion; the client
portal. Recorded here so their absence reads as a decision rather than an oversight.

## Architecture

Existing stack is kept. Fastify + Kysely + PostgreSQL on the server, React + Vite
with the hand-written CSS design system on the client. Nothing is rewritten.

`app/web/src/data/modules.ts` stops being a data source and becomes navigation
configuration only. The four golden-path modules gain real pages backed by the API.
The remaining four modules keep their current static tables so the application still
presents as complete.

### Build order

| Day | Work |
|---|---|
| 1 | Migrations V018–V022, Kysely codegen, typed data layer, seed script, BRAC Bank tokens, `/api` port fix |
| 2 | Asset Registry intake and price snapshot (golden path steps 1–2) |
| 3 | Unit Registry and NAV engine (steps 3–4) |
| 4 | Compliance reporting, rehearsal, hardening |

### Price source as a port

The price source is an interface with two adapters:

- `SeededPriceSource` — local fixture data, used until credentials arrive.
- `DsePortalPriceSource` — read-only connection to the `dse-portal` Supabase project.

Selection is by configuration. This keeps the build unblocked while credentials are
outstanding, and makes the swap a config change rather than a rewrite. The
connection is read-only: the Custodian system never writes to `dse-portal`.

## Schema changes

### V018 — Market prices

```
mkt_price_snapshots
  id BIGSERIAL PK
  valuation_date DATE NOT NULL
  asset_id BIGINT NOT NULL FK cst_assets
  close_price NUMERIC(18,6) NOT NULL
  source VARCHAR(30) NOT NULL CHECK IN ('dse_portal','manual','seed')
  captured_at TIMESTAMPTZ NOT NULL
  captured_by BIGINT FK core_users
  UNIQUE (valuation_date, asset_id)
```

Also adds `market_value NUMERIC(18,4)` and `valuation_date DATE` to `cst_holdings`,
written by the valuation run. `average_cost` is retained, so cost and market value
are visible side by side.

### V019 — Certificate registry

The current schema represents dematerialised holdings via
`cst_custody_accounts.cdbl_bo_id` but has no representation of certificate holdings
at all.

```
fund_unit_certificates
  id BIGSERIAL PK
  unit_holder_id BIGINT NOT NULL FK fund_unit_holders
  certificate_number VARCHAR(50) NOT NULL UNIQUE
  folio_number VARCHAR(50) NOT NULL
  distinctive_from NUMERIC(18,4) NOT NULL
  distinctive_to NUMERIC(18,4) NOT NULL
  units NUMERIC(18,4) NOT NULL
  status VARCHAR(20) CHECK IN ('active','cancelled')
  issued_at TIMESTAMPTZ NOT NULL
  CHECK (distinctive_to >= distinctive_from)
```

Adds `registry_type VARCHAR(20) CHECK IN ('demat_bo','e_certificate')` to
`fund_unit_holders`, and `holding_form` to `cst_custody_accounts`. Adds
`certificate` to the `doc_documents.document_type` CHECK constraint.

### V020 — Unit holder identity and balance integrity

`fund_unit_holders` is currently an island: a free-text name and tax id with no link
to client or KYC records, and a `units_held` column that no trigger maintains.

- FK `fund_unit_holders.client_id → cst_clients`
- FK `fund_unit_holders.kyc_profile_id → aml_kyc_profiles`
- Trigger `fn_unit_holder_balance_sync` on `fund_unit_transactions`, maintaining
  `units_held` on execution, mirroring the existing `fn_holdings_sync` pattern used
  by `cst_holdings`.

### V021 — Trustee reporting

`reg_report_templates.regulator` currently admits only `bsec | bangladesh_bank |
internal`, so a trustee cannot be a report destination. `reg_report_runs` has no
`fund_id`.

- New table `reg_regulators` (code, name, type) replacing string literals.
- New table `reg_trustee_reports` linking a report run to a trustee and a published
  NAV calculation.
- `trustee` added to the regulator CHECK constraint.
- `fund_id BIGINT FK fund_funds` added to `reg_report_runs`.

### V022 — Role scoping and custodian/trustee separation

Funds are organised asset-manager-wise, so entitlement must be scoped to an entity,
not merely to a role. There is currently no link between a user and the AMC or
trustee they act for.

```
core_user_scopes
  id BIGSERIAL PK
  user_id BIGINT NOT NULL FK core_users
  scope_type VARCHAR(20) NOT NULL CHECK IN ('amc','trustee','custodian')
  entity_id BIGINT              -- fund_amcs.id or fund_trustees.id; NULL for custodian
  UNIQUE (user_id, scope_type, entity_id)
```

Every fund-scoped query filters through this table. An AMC user resolves to
`fund_funds.amc_id IN (their scoped AMCs)`; a trustee user to
`fund_funds.trustee_id IN (their scoped trustees)`. Custodian scope sees all funds.

```
fn_enforce_custodian_trustee_separation()
```

A trigger on `core_user_scopes` and on `fund_funds` rejecting any assignment that
would make one entity both custodian and trustee of the same fund, per BSEC (Mutual
Fund) Rules 2025. Enforced in the database, not only in application code.

## The golden path

### Step 1 — Asset Registry intake

The AMC user uploads a holdings statement against a fund. Custodian ops reviews it
line by line and verifies or rejects each line. Verified lines post to
`cst_holding_movements`, which is INSERT-only and already trigger-synced into
`cst_holdings`.

Real: document upload into `doc_documents`, a verification state machine, and the
existing balance constraint `total_quantity = free + pledged + blocked + lien`.

### Step 2 — Price capture

Custodian ops selects a valuation date and captures DSE closing prices, which are
written to `mkt_price_snapshots` with source and timestamp.

### Step 3 — Unit Registry

An investor's KYC is recorded in `aml_kyc_profiles`. Once cleared, a subscription
may be accepted and units issued into one of two registries:

- **Dematerialised (BO)** — mapped to a CDBL BO account.
- **E-certificate (non-BO)** — certificate number, folio, distinctive number range.

Real: a subscription is **blocked** when KYC is not cleared. Unit balances move by
database trigger, never by hand.

### Step 4 — NAV calculation

```
net_assets   = Σ(holding.quantity × snapshot.close_price) − liabilities
nav_per_unit = net_assets ÷ units_outstanding
```

Components are written to `fund_nav_line_items` so the number is auditable on
screen rather than asserted. The run moves draft → approved → published, where
approval must be performed by a **different user** than the one who drafted it,
using the existing `core_approval_requests` maker-checker table. A published NAV is
immutable.

### Step 5 — Compliance reporting

Two outputs generated from the **published** NAV and locked to its
`nav_calculation_id`:

- **Trustee report** — for Sandhani Life Insurance or BGIC, covering the two funds
  under that trustee and scoped so neither trustee sees the other's funds.
- **BSEC monthly filing** — against the existing `rule_15_monthly` template type.

Validation errors surface through `reg_report_validation_errors`. Submission is
logged to `reg_submissions`.

Every figure in this step traces back to a document uploaded in step 1. That
traceability is the demonstration.

## Roles and demo cast

Role separation is a substantive part of the demonstration, not set dressing.

| User | Role | Scope | Demonstrates |
|---|---|---|---|
| UCB AMC user | Asset manager | UCB Asset Management | Submits holdings documents; sees only UCB's fund; cannot touch NAV |
| Edge AMC user | Asset manager | Edge Asset Management | Same rights, different fund — proves AMC isolation |
| Custodian ops | Maker | All funds | Verifies assets, captures prices, drafts NAV |
| Custodian manager | Checker | All funds | Approves and publishes NAV |
| Compliance officer | Reporting | All funds | Generates trustee and BSEC filings |
| Trustee user | Read-only | Sandhani Life | Sees own fund only; structurally barred from custodian actions |

Two AMC logins exist specifically so the demonstration can show one asset manager
being unable to see another's fund. Segregation asserted is unconvincing;
segregation shown by switching login is not.

### Seeded entities

Funds are organised asset-manager-wise, one fund per AMC, two funds per trustee.

| Asset manager | Fund | Type | Trustee |
|---|---|---|---|
| UCB Asset Management | UCB Balanced Growth Fund | Open-end | Sandhani Life Insurance |
| Ekush Asset Management | Ekush First Unit Fund | Open-end | Sandhani Life Insurance |
| Edge Asset Management | Edge Bangladesh Equity Fund | Open-end | BGIC |
| Prime Finance Asset Management | Prime Finance First Mutual Fund | Open-end | BGIC |

Regulator: BSEC. All four funds are open-end so the golden path runs on any of
them. Every fund list, asset registry intake queue, NAV run and report in the
application is grouped and filtered by asset manager.

The asset manager names are real Bangladeshi AMCs, supplied by the user. **The fund
names are placeholders** chosen to be plausible against each manager; they live in
the seed script alone and can be replaced with actual fund names by editing one
file.

## Branding

BRAC Bank PLC brand tokens, taken from the logo served at `bracbank.com/logo.svg`.
Note that the widely-cited magenta `#EC008C` belongs to BRAC the development
organisation, not to the bank.

| Token | From | To |
|---|---|---|
| `--accent` | `#0E6F66` teal | `#006CB5` BRAC blue |
| `--gold` | `#96702A` | `#E3A624` |
| `--nav-bg` | `#0C1B2A` | Deep blue derived from the logo |
| Tints | existing | `#007EBB`, `#5D96C7`, `#92B2D8`, `#C5D3E3`, `#BDBFC1` |

A token swap only. The structure of `app/web/src/index.css` is untouched.

## Testing

Four days does not permit broad coverage, so tests concentrate where being wrong is
fatal — the arithmetic and the gates.

- **NAV arithmetic**, including the edge cases: zero units outstanding, an asset
  held but not priced, and liabilities exceeding assets.
- **Unit balance trigger** — `units_held` tracks executed transactions exactly.
- **KYC gate** — a subscription against an uncleared profile is refused.
- **Custodian/trustee separation** — the V022 trigger rejects a conflicting grant.

Screens receive manual rehearsal rather than automated coverage.

### Failure modes

An asset held but missing a price **fails the NAV run** and names the unpriced
assets. It does not silently value them at zero. This failure is worth
demonstrating live: it shows the system refusing to produce a number it cannot
justify.

## Known repository defects fixed along the way

- `app/web/vite.config.ts` proxies `/api` to port 4000; the server listens on 3001.
- `app/server/package.json` declares Express, `cors` and `helmet` while the source
  imports Fastify, `@fastify/*` and Kysely. Resolved during this work; the unused
  Express-era dependencies are removed.
- `app/server/src/db/types.ts` is an empty stub until codegen runs.

## Open items

- **`dse-portal` Supabase credentials.** Outstanding. The port/adapter design keeps
  the build unblocked, but until credentials arrive the demo runs on seeded DSE
  prices rather than live portal data. This is the critical path item.
- Asset manager names are confirmed. **Fund names remain placeholders** — supply the
  real ones and they change in the seed script only.
- Trustee-to-fund assignment is assumed, not verified against actual trust deeds.
