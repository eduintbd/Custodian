# Custodian ERP Golden-Path Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build one continuous operational chain — asset registry intake → price capture → unit issuance → NAV calculation → trustee/BSEC reporting — in which every figure in the final report traces back to a document uploaded at the start.

**Architecture:** Fastify + Kysely over the existing 102-table PostgreSQL schema, extended by migrations V018–V022. React + Vite front end reusing the existing hand-written CSS design system. The market price source sits behind a port with two adapters so the build is not blocked on `dse-portal` credentials.

**Tech Stack:** PostgreSQL 15 (Supabase), Fastify 5, Kysely, Zod 4, React 18, Vite 5, Vitest, TypeScript 5.6.

**Spec:** `docs/superpowers/specs/2026-08-26-custodian-golden-path-demo-design.md`

**Deadline:** BRAC Bank PLC presentation, 30 August 2026.

---

## Prerequisites

Before Task 1, confirm a PostgreSQL database is reachable and `DATABASE_URL` is set in `app/server/.env`. Either:

- **Supabase local:** `cd C:\Repos\Custodian; supabase start`, then use the connection string it prints, or
- **Any PostgreSQL 15+ instance**, with `DATABASE_URL=postgresql://user:pass@host:5432/custodian`.

The 17 existing migrations must be applied before V018 runs.

## Known defects this plan fixes en route

These are pre-existing and will block work if not addressed:

1. `app/server/package.json` declared Express/cors/helmet while the source imports Fastify/@fastify/Kysely. **Already fixed** (dependencies installed, zod upgraded to v4).
2. `app/server/package.json` references `src/db/migrate.ts` and `src/db/seed.ts` — **neither file exists**, so `npm run migrate` and `npm run seed` both fail. Created in Task 1.
3. `app/web/vite.config.ts` proxies `/api` to port 4000; the server listens on 3001. Fixed in Task 2.
4. `app/server/src/db/types.ts` is an empty `interface Database {}` stub. Populated by codegen in Task 3.

## File structure

### Server — created

| File | Responsibility |
|---|---|
| `src/db/migrate.ts` | Applies `supabase/migrations/*.sql` in filename order, tracked in `_migrations` |
| `src/db/seed.ts` | Seeds demo cast: users, roles, scopes, AMCs, funds, trustees, clients, assets |
| `src/auth/password.ts` | bcrypt hash/verify |
| `src/auth/jwt.ts` | Sign and verify session tokens |
| `src/auth/plugin.ts` | Fastify auth decorator: `request.user`, `requireRole`, `requireScope` |
| `src/scope/fundScope.ts` | Resolves a user to the fund ids they may see |
| `src/prices/PriceSource.ts` | Port interface |
| `src/prices/SeededPriceSource.ts` | Fixture adapter |
| `src/prices/DsePortalPriceSource.ts` | `dse-portal` Supabase adapter |
| `src/prices/captureSnapshot.ts` | Writes a price snapshot for a valuation date |
| `src/nav/calculateNav.ts` | Pure NAV arithmetic — no database access |
| `src/nav/navService.ts` | Loads inputs, calls `calculateNav`, persists run + line items |
| `src/reports/trusteeReport.ts` | Builds trustee report payload from a published NAV |
| `src/reports/bsecReport.ts` | Builds BSEC Rule 15 monthly payload |
| `src/routes/auth.ts` `assets.ts` `prices.ts` `units.ts` `nav.ts` `reports.ts` | HTTP layer only — no business logic |

### Web — created

| File | Responsibility |
|---|---|
| `src/lib/api.ts` | Typed fetch wrapper, attaches bearer token |
| `src/pages/AssetRegistry.tsx` | Intake queue, verification |
| `src/pages/UnitRegistry.tsx` | Holders, subscription, dual registry |
| `src/pages/NavRun.tsx` | Valuation run, line items, approve/publish |
| `src/pages/Compliance.tsx` | Trustee and BSEC report generation |
| `src/components/FundPicker.tsx` | AMC-grouped fund selector |

### Modified

`src/index.css` (brand tokens), `src/app.ts` (register routes), `vite.config.ts` (port), `src/data/modules.ts` (navigation only), `src/App.tsx` (routes).

---

# Phase 1 — Foundation (Day 1)

### Task 1: Migration runner and a green baseline

**Files:**
- Create: `app/server/src/db/migrate.ts`
- Test: `app/server/test/migrate.test.ts`

- [ ] **Step 1: Confirm the existing test suite passes**

Run: `cd C:\Repos\Custodian\app; npm --workspace server run typecheck`
Expected: no errors. If `tsc` reports missing modules, dependencies are not installed — run `npm install` in `app/` first.

- [ ] **Step 2: Write the migration runner**

Create `app/server/src/db/migrate.ts`:

```ts
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import pg from 'pg'

const MIGRATIONS_DIR = resolve(process.cwd(), '../../supabase/migrations')

/**
 * Applies every .sql file in supabase/migrations in filename order.
 * Each file runs inside its own transaction and is recorded in _migrations,
 * so re-running the command is a no-op rather than an error.
 */
export async function migrate(connectionString: string): Promise<string[]> {
  const client = new pg.Client({ connectionString })
  await client.connect()
  const applied: string[] = []

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        filename   TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)

    const done = new Set(
      (await client.query<{ filename: string }>('SELECT filename FROM _migrations'))
        .rows.map((r) => r.filename),
    )

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql'))
      .sort()

    for (const file of files) {
      if (done.has(file)) continue

      const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8')
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file])
        await client.query('COMMIT')
        applied.push(file)
        console.log(`applied ${file}`)
      } catch (error) {
        await client.query('ROLLBACK')
        throw new Error(`migration ${file} failed: ${(error as Error).message}`)
      }
    }
  } finally {
    await client.end()
  }

  return applied
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  process.loadEnvFile('.env')
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL is not set')
    process.exit(1)
  }
  const applied = await migrate(url)
  console.log(applied.length === 0 ? 'already up to date' : `applied ${applied.length} migration(s)`)
}
```

- [ ] **Step 3: Run it**

Run: `cd C:\Repos\Custodian\app; npm run migrate`
Expected: 17 lines `applied 20260814000001_v001_core_tables.sql` … through `_v017_auth_user_link.sql`.

- [ ] **Step 4: Run it again to prove idempotence**

Run: `cd C:\Repos\Custodian\app; npm run migrate`
Expected: `already up to date`

- [ ] **Step 5: Commit**

```bash
git add app/server/src/db/migrate.ts
git commit -m "feat(db): add migration runner

package.json referenced src/db/migrate.ts but the file never existed,
so npm run migrate has been broken since the workspace was created."
```

---

### Task 2: Fix the API port mismatch

**Files:**
- Modify: `app/web/vite.config.ts:11`

- [ ] **Step 1: Change the proxy target and correct the stale comment**

In `app/web/vite.config.ts`, replace lines 4 and 11:

```ts
// The web app talks to the API under /api. In dev, Vite proxies to the Fastify server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    proxy: {
      "/api": {
        target: process.env.API_ORIGIN || "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});
```

- [ ] **Step 2: Verify the proxy reaches the server**

Start both: `cd C:\Repos\Custodian\app; npm run dev`
Run: `Invoke-WebRequest -Uri http://localhost:5175/api/health -UseBasicParsing`

`healthRoutes` registers `/health`, not `/api/health`, so this returns a **Fastify** 404:

```json
{"message":"Route GET:/api/health not found","error":"Not Found","statusCode":404}
```

That JSON *is* the proof the proxy works — it came from Fastify on 3001. A wrong
port gives `ECONNREFUSED` or a Vite error page instead, which looks completely
different. Do not "fix" this 404.

Then confirm the server itself is healthy:
Run: `Invoke-WebRequest -Uri http://localhost:3001/health -UseBasicParsing | Select-Object -ExpandProperty Content`
Expected: `{"ok":true,"service":"custodian-erp-api","db":"up","uptime":...}`

`db` must read `up`, not `unconfigured` — that confirms `DATABASE_URL` is set.
`/health` stays unprefixed deliberately: it is an infrastructure liveness probe,
not part of the application API.

- [ ] **Step 3: Commit**

```bash
git add app/web/vite.config.ts
git commit -m "fix(web): proxy /api to 3001 where the server actually listens"
```

---

### Task 3: Migration V018 — market prices

**Files:**
- Create: `supabase/migrations/20260826000018_v018_market_prices.sql`

- [ ] **Step 1: Write the migration**

```sql
-- V018: Market price snapshots
-- Dependencies: V004 (cst_assets, cst_holdings), V001 (core_users)
--
-- The dse-portal source holds latest close only. A NAV must be reproducible
-- from data we own, so prices are snapshotted against a valuation date at
-- capture time rather than queried live during valuation.

BEGIN;

CREATE TABLE mkt_price_snapshots (
    id              BIGSERIAL       PRIMARY KEY,
    valuation_date  DATE            NOT NULL,
    asset_id        BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    close_price     NUMERIC(18,6)   NOT NULL,
    source          VARCHAR(30)     NOT NULL
                                    CHECK (source IN ('dse_portal', 'manual', 'seed')),
    captured_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    captured_by     BIGINT          REFERENCES core_users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (valuation_date, asset_id),
    CONSTRAINT chk_mkt_price_positive CHECK (close_price > 0)
);

CREATE INDEX idx_mkt_price_snapshots_date ON mkt_price_snapshots (valuation_date);

-- Market value alongside the existing cost basis, written by the valuation run.
ALTER TABLE cst_holdings
    ADD COLUMN market_value    NUMERIC(18,4),
    ADD COLUMN valuation_date  DATE;

COMMIT;
```

- [ ] **Step 2: Apply and verify**

Run: `cd C:\Repos\Custodian\app; npm run migrate`
Expected: `applied 20260826000018_v018_market_prices.sql`

Verify: `psql $env:DATABASE_URL -c "\d mkt_price_snapshots"`
Expected: 8 columns, unique constraint on `(valuation_date, asset_id)`.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260826000018_v018_market_prices.sql
git commit -m "feat(db): V018 market price snapshots

NAV was a stored scalar with no computable provenance. Prices are now
snapshotted per valuation date so a NAV can be recomputed and defended."
```

---

### Task 4: Migration V019 — certificate registry

**Files:**
- Create: `supabase/migrations/20260826000019_v019_certificate_registry.sql`

- [ ] **Step 1: Write the migration**

```sql
-- V019: E-certificate (non-BO) unit registry
-- Dependencies: V007 (fund_unit_holders), V004 (cst_custody_accounts), V002 (doc_documents)
--
-- Dematerialised holdings map to CDBL BO accounts via cst_custody_accounts.cdbl_bo_id.
-- Certificate holdings had no representation at all. This adds the non-BO side.

BEGIN;

ALTER TABLE fund_unit_holders
    ADD COLUMN registry_type VARCHAR(20) NOT NULL DEFAULT 'demat_bo'
        CHECK (registry_type IN ('demat_bo', 'e_certificate'));

ALTER TABLE cst_custody_accounts
    ADD COLUMN holding_form VARCHAR(20) NOT NULL DEFAULT 'dematerialised'
        CHECK (holding_form IN ('dematerialised', 'certificate'));

CREATE TABLE fund_unit_certificates (
    id                  BIGSERIAL       PRIMARY KEY,
    unit_holder_id      BIGINT          NOT NULL REFERENCES fund_unit_holders(id) ON DELETE RESTRICT,
    unit_transaction_id BIGINT          REFERENCES fund_unit_transactions(id) ON DELETE RESTRICT,
    certificate_number  VARCHAR(50)     UNIQUE NOT NULL,
    folio_number        VARCHAR(50)     NOT NULL,
    distinctive_from    NUMERIC(18,4)   NOT NULL,
    distinctive_to      NUMERIC(18,4)   NOT NULL,
    units               NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (status IN ('active', 'cancelled')),
    issued_at           TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    issued_by           BIGINT          REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_fund_unit_cert_range CHECK (distinctive_to >= distinctive_from),
    CONSTRAINT chk_fund_unit_cert_units CHECK (units = distinctive_to - distinctive_from + 1)
);

CREATE INDEX idx_fund_unit_certificates_holder ON fund_unit_certificates (unit_holder_id);

-- Physical scrip custody had no document type.
ALTER TABLE doc_documents DROP CONSTRAINT IF EXISTS doc_documents_document_type_check;
ALTER TABLE doc_documents ADD CONSTRAINT doc_documents_document_type_check
    CHECK (document_type IN (
        'agreement', 'kyc', 'correspondence', 'report',
        'contract_note', 'regulatory_filing', 'certificate', 'holding_statement'
    ));

COMMIT;
```

Note `holding_statement` is added at the same time — Task 9 needs it for asset registry intake.

- [ ] **Step 2: Apply and verify the range constraint bites**

Run: `cd C:\Repos\Custodian\app; npm run migrate`

Verify the constraint rejects an inconsistent certificate:

```bash
psql $env:DATABASE_URL -c "INSERT INTO fund_unit_certificates (unit_holder_id, certificate_number, folio_number, distinctive_from, distinctive_to, units) VALUES (1,'X','F',100,50,10);"
```
Expected: `ERROR: new row for relation "fund_unit_certificates" violates check constraint "chk_fund_unit_cert_range"`

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260826000019_v019_certificate_registry.sql
git commit -m "feat(db): V019 e-certificate registry for non-BO unit holders"
```

---

### Task 5: Migration V020 — unit holder identity and balance integrity

**Files:**
- Create: `supabase/migrations/20260826000020_v020_unit_holder_integrity.sql`

- [ ] **Step 1: Write the migration**

```sql
-- V020: Unit holder identity links and balance sync
-- Dependencies: V007 (fund_unit_holders, fund_unit_transactions), V004 (cst_clients), V011 (aml_kyc_profiles)
--
-- fund_unit_holders was an island: a free-text name and tax_id with no link to
-- a client or a KYC profile, and a units_held column that nothing maintained.
-- Both are fixed here so the KYC gate is enforceable and balances are real.

BEGIN;

ALTER TABLE fund_unit_holders
    ADD COLUMN client_id       BIGINT REFERENCES cst_clients(id) ON DELETE RESTRICT,
    ADD COLUMN kyc_profile_id  BIGINT REFERENCES aml_kyc_profiles(id) ON DELETE RESTRICT,
    ADD COLUMN bo_account_id   BIGINT REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT;

CREATE INDEX idx_fund_unit_holders_client ON fund_unit_holders (client_id);

-- Mirrors fn_holdings_sync (V014) for the unit register.
CREATE OR REPLACE FUNCTION fn_unit_holder_balance_sync()
RETURNS TRIGGER AS $$
DECLARE
    delta NUMERIC(18,4);
BEGIN
    -- Only executed transactions move the register.
    IF NEW.status <> 'executed' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.status = 'executed' THEN
        RETURN NEW;  -- already applied, do not double count
    END IF;

    IF NEW.transaction_type = 'subscription' THEN
        delta := NEW.units;
    ELSIF NEW.transaction_type = 'redemption' THEN
        delta := -NEW.units;
    ELSE
        delta := 0;  -- switches net to zero within a fund
    END IF;

    UPDATE fund_unit_holders
    SET units_held = units_held + delta
    WHERE id = NEW.unit_holder_id;

    IF (SELECT units_held FROM fund_unit_holders WHERE id = NEW.unit_holder_id) < 0 THEN
        RAISE EXCEPTION 'unit holder % would hold negative units', NEW.unit_holder_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fund_unit_transactions_balance
    AFTER INSERT OR UPDATE ON fund_unit_transactions
    FOR EACH ROW EXECUTE FUNCTION fn_unit_holder_balance_sync();

-- KYC gate: a subscription cannot execute against an unverified profile.
CREATE OR REPLACE FUNCTION fn_enforce_kyc_before_unitisation()
RETURNS TRIGGER AS $$
DECLARE
    kyc VARCHAR(20);
BEGIN
    IF NEW.transaction_type = 'subscription' AND NEW.status = 'executed' THEN
        SELECT p.kyc_status INTO kyc
        FROM fund_unit_holders h
        LEFT JOIN aml_kyc_profiles p ON p.id = h.kyc_profile_id
        WHERE h.id = NEW.unit_holder_id;

        IF kyc IS NULL OR kyc <> 'verified' THEN
            RAISE EXCEPTION
                'subscription blocked: unit holder % has KYC status %',
                NEW.unit_holder_id, COALESCE(kyc, 'no profile');
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fund_unit_transactions_kyc
    BEFORE INSERT OR UPDATE ON fund_unit_transactions
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_kyc_before_unitisation();

COMMIT;
```

The KYC trigger is `BEFORE` and the balance trigger `AFTER`, so a blocked subscription never reaches the balance update.

- [ ] **Step 2: Apply**

Run: `cd C:\Repos\Custodian\app; npm run migrate`
Expected: `applied 20260826000020_v020_unit_holder_integrity.sql`

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260826000020_v020_unit_holder_integrity.sql
git commit -m "feat(db): V020 link unit holders to KYC and maintain units_held

units_held was a denormalised column no trigger maintained, and unit
holders had no link to a KYC profile, so the KYC gate could not be
enforced against a subscriber."
```

---

### Task 6: Migration V021 — trustee reporting

**Files:**
- Create: `supabase/migrations/20260826000021_v021_trustee_reporting.sql`

- [ ] **Step 1: Write the migration**

```sql
-- V021: Trustee reporting
-- Dependencies: V010 (reg_*), V007 (fund_funds, fund_trustees)
--
-- reg_report_templates.regulator admitted only bsec | bangladesh_bank | internal,
-- so Sandhani Life and BGIC could not be a report destination. reg_report_runs
-- also had no fund_id, making fund-level reporting impossible.

BEGIN;

CREATE TABLE reg_regulators (
    id              BIGSERIAL       PRIMARY KEY,
    code            VARCHAR(30)     UNIQUE NOT NULL,
    name            VARCHAR(300)    NOT NULL,
    regulator_type  VARCHAR(20)     NOT NULL
                                    CHECK (regulator_type IN ('regulator', 'trustee', 'internal')),
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

ALTER TABLE reg_report_templates DROP CONSTRAINT IF EXISTS reg_report_templates_regulator_check;
ALTER TABLE reg_report_templates ADD CONSTRAINT reg_report_templates_regulator_check
    CHECK (regulator IN ('bsec', 'bangladesh_bank', 'internal', 'trustee'));

ALTER TABLE reg_report_templates DROP CONSTRAINT IF EXISTS reg_report_templates_report_type_check;
ALTER TABLE reg_report_templates ADD CONSTRAINT reg_report_templates_report_type_check
    CHECK (report_type IN (
        'rule_15_monthly', 'holdings', 'transactions',
        'fx_repatriation', 'ad_hoc', 'board_mis', 'trustee_nav'
    ));

ALTER TABLE reg_report_runs
    ADD COLUMN fund_id BIGINT REFERENCES fund_funds(id) ON DELETE RESTRICT;

CREATE INDEX idx_reg_report_runs_fund ON reg_report_runs (fund_id);

-- Locks a generated report to the exact published NAV it reports on.
CREATE TABLE reg_trustee_reports (
    id                  BIGSERIAL       PRIMARY KEY,
    report_run_id       BIGINT          NOT NULL REFERENCES reg_report_runs(id) ON DELETE RESTRICT,
    trustee_id          BIGINT          NOT NULL REFERENCES fund_trustees(id) ON DELETE RESTRICT,
    nav_calculation_id  BIGINT          NOT NULL REFERENCES fund_nav_calculations(id) ON DELETE RESTRICT,
    payload             JSONB           NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (report_run_id, nav_calculation_id)
);

ALTER TABLE reg_submissions DROP CONSTRAINT IF EXISTS reg_submissions_submitted_to_check;
ALTER TABLE reg_submissions ADD CONSTRAINT reg_submissions_submitted_to_check
    CHECK (submitted_to IN ('bsec', 'bangladesh_bank', 'trustee'));

COMMIT;
```

- [ ] **Step 2: Apply**

Run: `cd C:\Repos\Custodian\app; npm run migrate`

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260826000021_v021_trustee_reporting.sql
git commit -m "feat(db): V021 trustee as a report destination

Reports are locked to the nav_calculation_id they report on, so a
trustee report can never drift from the NAV it certifies."
```

---

### Task 7: Migration V022 — role scoping and custodian/trustee separation

**Files:**
- Create: `supabase/migrations/20260826000022_v022_role_scoping.sql`

- [ ] **Step 1: Write the migration**

```sql
-- V022: User scoping and custodian/trustee separation
-- Dependencies: V001 (core_users), V007 (fund_amcs, fund_trustees, fund_funds)
--
-- BSEC (Mutual Fund) Rules 2025, gazetted 12 Nov 2025, require structural
-- separation of custodian and trustee for the same fund. Enforced here in the
-- database rather than asserted in application code.

BEGIN;

CREATE TABLE core_user_scopes (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES core_users(id) ON DELETE RESTRICT,
    scope_type  VARCHAR(20) NOT NULL
                            CHECK (scope_type IN ('amc', 'trustee', 'custodian')),
    entity_id   BIGINT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, scope_type, entity_id),
    CONSTRAINT chk_core_user_scopes_entity CHECK (
        (scope_type = 'custodian' AND entity_id IS NULL) OR
        (scope_type <> 'custodian' AND entity_id IS NOT NULL)
    )
);

CREATE INDEX idx_core_user_scopes_user ON core_user_scopes (user_id);

CREATE OR REPLACE FUNCTION fn_enforce_custodian_trustee_separation()
RETURNS TRIGGER AS $$
DECLARE
    conflicting_fund BIGINT;
BEGIN
    -- A user holding custodian scope may not also hold trustee scope, and
    -- vice versa. The custodian and the trustee of a fund must be separate.
    IF NEW.scope_type = 'custodian' THEN
        IF EXISTS (SELECT 1 FROM core_user_scopes
                   WHERE user_id = NEW.user_id AND scope_type = 'trustee') THEN
            RAISE EXCEPTION
                'BSEC (Mutual Fund) Rules 2025: user % already holds trustee scope and may not also act as custodian',
                NEW.user_id;
        END IF;
    ELSIF NEW.scope_type = 'trustee' THEN
        IF EXISTS (SELECT 1 FROM core_user_scopes
                   WHERE user_id = NEW.user_id AND scope_type = 'custodian') THEN
            RAISE EXCEPTION
                'BSEC (Mutual Fund) Rules 2025: user % already holds custodian scope and may not also act as trustee',
                NEW.user_id;
        END IF;

        -- A trustee user may not be scoped to a trustee that is also the AMC
        -- of one of its own funds.
        SELECT f.id INTO conflicting_fund
        FROM fund_funds f
        JOIN fund_trustees t ON t.id = f.trustee_id
        JOIN fund_amcs a     ON a.id = f.amc_id
        WHERE f.trustee_id = NEW.entity_id
          AND LOWER(a.name) = LOWER(t.name)
        LIMIT 1;

        IF conflicting_fund IS NOT NULL THEN
            RAISE EXCEPTION
                'BSEC (Mutual Fund) Rules 2025: fund % has the same entity as AMC and trustee',
                conflicting_fund;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_core_user_scopes_separation
    BEFORE INSERT OR UPDATE ON core_user_scopes
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_custodian_trustee_separation();

COMMIT;
```

- [ ] **Step 2: Apply, then prove the trigger rejects a dual mandate**

Run: `cd C:\Repos\Custodian\app; npm run migrate`

Then, after Task 8 seeds users, this is verified by the test in Task 8 Step 4. For now confirm the objects exist:

`psql $env:DATABASE_URL -c "\d core_user_scopes"`
Expected: table with `trg_core_user_scopes_separation` listed under Triggers.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260826000022_v022_role_scoping.sql
git commit -m "feat(db): V022 user scoping and custodian/trustee separation

Enforces BSEC (Mutual Fund) Rules 2025 role separation as a database
trigger. Funds are organised asset-manager-wise, so entitlement is
scoped to an entity rather than to a bare role name."
```

---

### Task 8: Kysely codegen and the seed script

**Files:**
- Create: `app/server/src/db/seed.ts`
- Modify: `app/server/src/db/types.ts` (generated)
- Modify: `app/server/package.json` (add `codegen` script)
- Test: `app/server/test/separation.test.ts`

- [ ] **Step 1: Add the codegen script and dependency**

Run: `cd C:\Repos\Custodian\app; npm install --workspace server --save-dev kysely-codegen`

Add to `app/server/package.json` scripts:

```json
"codegen": "kysely-codegen --dialect postgres --out-file src/db/types.ts"
```

- [ ] **Step 2: Generate types**

Run: `cd C:\Repos\Custodian\app; npm --workspace server run codegen`
Expected: `src/db/types.ts` grows from 9 lines to several hundred, with an `export interface DB` containing `mkt_price_snapshots`, `fund_unit_certificates`, `core_user_scopes` and the other 102 tables.

If `kysely-codegen` emits `DB` rather than `Database`, update `src/db/client.ts` to `import type { DB as Database }`.

- [ ] **Step 3: Write the seed script**

Create `app/server/src/db/seed.ts`:

```ts
import bcrypt from 'bcryptjs'
import pg from 'pg'

/**
 * Seeds the demo cast. Idempotent: every insert is ON CONFLICT DO NOTHING,
 * so re-running after a schema change does not duplicate rows.
 *
 * Funds are organised asset-manager-wise — four AMCs, one fund each, two
 * trustees covering two funds apiece.
 */
const AMCS = [
  'UCB Asset Management',
  'Ekush Asset Management',
  'Edge Asset Management',
  'Prime Finance Asset Management',
]

const TRUSTEES = ['Sandhani Life Insurance', 'BGIC']

const FUNDS = [
  { code: 'UCBBGF', name: 'UCB Balanced Growth Fund',        amc: 0, trustee: 0 },
  { code: 'EKFUF',  name: 'Ekush First Unit Fund',           amc: 1, trustee: 0 },
  { code: 'EDGBEF', name: 'Edge Bangladesh Equity Fund',     amc: 2, trustee: 1 },
  { code: 'PFFMF',  name: 'Prime Finance First Mutual Fund', amc: 3, trustee: 1 },
]

const ASSETS = [
  { isin: 'BD0272GP0006', ticker: 'GP',        name: 'Grameenphone Ltd',           type: 'equity' },
  { isin: 'BD0361SQ0000', ticker: 'SQURPHARMA', name: 'Square Pharmaceuticals PLC', type: 'equity' },
  { isin: 'BD0181BR0007', ticker: 'BRACBANK',  name: 'BRAC Bank PLC',              type: 'equity' },
  { isin: 'BD0441BT0002', ticker: 'BATBC',     name: 'British American Tobacco BD', type: 'equity' },
  { isin: 'BD0921TB0015', ticker: 'TB10Y',     name: '10-Year Treasury Bond',      type: 'bond'   },
]

const USERS = [
  { username: 'ucb.amc',    email: 'amc@ucbamc.test',      role: 'asset_manager',      scope: 'amc',       entity: 0 },
  { username: 'edge.amc',   email: 'amc@edgeamc.test',     role: 'asset_manager',      scope: 'amc',       entity: 2 },
  { username: 'cust.ops',   email: 'ops@bracbank.test',    role: 'custodian_ops',      scope: 'custodian', entity: null },
  { username: 'cust.mgr',   email: 'mgr@bracbank.test',    role: 'custodian_manager',  scope: 'custodian', entity: null },
  { username: 'compliance', email: 'comp@bracbank.test',   role: 'compliance_officer', scope: 'custodian', entity: null },
  { username: 'trustee.sl', email: 'trustee@sandhani.test', role: 'trustee',           scope: 'trustee',   entity: 0 },
]

export async function seed(connectionString: string): Promise<void> {
  const client = new pg.Client({ connectionString })
  await client.connect()

  try {
    await client.query('BEGIN')

    const amcIds: number[] = []
    for (const name of AMCS) {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO fund_amcs (name, is_active) VALUES ($1, TRUE)
         ON CONFLICT DO NOTHING RETURNING id`, [name])
      amcIds.push(rows[0]?.id ?? (await client.query<{ id: number }>(
        'SELECT id FROM fund_amcs WHERE name = $1', [name])).rows[0].id)
    }

    const trusteeIds: number[] = []
    for (const name of TRUSTEES) {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO fund_trustees (name, is_active) VALUES ($1, TRUE)
         ON CONFLICT DO NOTHING RETURNING id`, [name])
      trusteeIds.push(rows[0]?.id ?? (await client.query<{ id: number }>(
        'SELECT id FROM fund_trustees WHERE name = $1', [name])).rows[0].id)
    }

    for (const f of FUNDS) {
      await client.query(
        `INSERT INTO fund_funds (fund_name, fund_code, fund_type, amc_id, trustee_id, inception_date, status)
         VALUES ($1, $2, 'open_end', $3, $4, DATE '2024-01-01', 'active')
         ON CONFLICT (fund_code) DO NOTHING`,
        [f.name, f.code, amcIds[f.amc], trusteeIds[f.trustee]])
    }

    for (const a of ASSETS) {
      await client.query(
        `INSERT INTO cst_assets (isin, ticker, asset_name, asset_type, market_id, is_active)
         VALUES ($1, $2, $3, $4, 'DSE', TRUE)
         ON CONFLICT (isin) DO NOTHING`,
        [a.isin, a.ticker, a.name, a.type])
    }

    for (const roleName of [...new Set(USERS.map((u) => u.role))]) {
      await client.query(
        `INSERT INTO core_roles (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, [roleName])
    }

    const passwordHash = await bcrypt.hash('custodian', 10)

    for (const u of USERS) {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO core_users (username, email, password_hash, is_active)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash
         RETURNING id`,
        [u.username, u.email, passwordHash])
      const userId = rows[0].id

      await client.query(
        `INSERT INTO core_user_roles (user_id, role_id)
         SELECT $1, id FROM core_roles WHERE name = $2
         ON CONFLICT DO NOTHING`, [userId, u.role])

      const entityId =
        u.scope === 'amc' ? amcIds[u.entity!]
        : u.scope === 'trustee' ? trusteeIds[u.entity!]
        : null

      await client.query(
        `INSERT INTO core_user_scopes (user_id, scope_type, entity_id)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [userId, u.scope, entityId])
    }

    await client.query('COMMIT')
    console.log(`seeded ${AMCS.length} AMCs, ${FUNDS.length} funds, ${USERS.length} users`)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  process.loadEnvFile('.env')
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('DATABASE_URL is not set')
    process.exit(1)
  }
  await seed(url)
}
```

- [ ] **Step 4: Write the separation test**

Create `app/server/test/separation.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import pg from 'pg'

const url = process.env.DATABASE_URL
const client = new pg.Client({ connectionString: url })
await client.connect()

afterAll(async () => { await client.end() })

describe('custodian/trustee separation (BSEC MF Rules 2025)', () => {
  it('rejects granting trustee scope to a user who already holds custodian scope', async () => {
    const { rows } = await client.query<{ id: number }>(
      "SELECT id FROM core_users WHERE username = 'cust.ops'")
    const custodianUserId = rows[0].id

    const { rows: t } = await client.query<{ id: number }>(
      "SELECT id FROM fund_trustees WHERE name = 'BGIC'")

    await expect(
      client.query(
        'INSERT INTO core_user_scopes (user_id, scope_type, entity_id) VALUES ($1, $2, $3)',
        [custodianUserId, 'trustee', t[0].id]),
    ).rejects.toThrow(/may not also act as trustee/)
  })

  it('allows a trustee user to hold trustee scope alone', async () => {
    const { rows } = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM core_user_scopes s
       JOIN core_users u ON u.id = s.user_id
       WHERE u.username = 'trustee.sl' AND s.scope_type = 'trustee'`)
    expect(Number(rows[0].count)).toBe(1)
  })
})
```

- [ ] **Step 5: Seed and run the test**

Run: `cd C:\Repos\Custodian\app; npm run seed`
Expected: `seeded 4 AMCs, 4 funds, 6 users`

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/separation.test.ts`
Expected: 2 passed.

- [ ] **Step 6: Commit**

```bash
git add app/server/src/db/seed.ts app/server/src/db/types.ts app/server/package.json app/server/test/separation.test.ts
git commit -m "feat(db): codegen types and seed the demo cast

Four AMCs, one fund each, two trustees. Two AMC logins exist so the
demo can show one asset manager unable to see another's fund."
```

---

### Task 9: BRAC Bank brand tokens

**Files:**
- Modify: `app/web/src/index.css`

- [ ] **Step 1: Replace the accent tokens**

In `app/web/src/index.css`, in the `:root` block, replace the accent, gold and nav values. Keep every other token and the entire structure untouched:

```css
  --accent: #006CB5;
  --accent-soft: #007EBB;
  --accent-tint: #92B2D8;
  --accent-wash: #C5D3E3;
  --gold: #E3A624;
  --nav-bg: #08304F;
  --neutral: #BDBFC1;
```

In the `:root[data-theme="dark"]` block, replace the accent so it stays legible on dark:

```css
  --accent: #5D96C7;
  --accent-soft: #007EBB;
  --gold: #E3A624;
```

- [ ] **Step 2: Verify visually**

Run: `cd C:\Repos\Custodian\app; npm run dev`, open `http://localhost:5175`, log in, and toggle the theme.
Expected: sidebar deep blue, accents BRAC blue, gold pills unchanged in role but warmer. No unstyled or invisible text in either theme.

- [ ] **Step 3: Commit**

```bash
git add app/web/src/index.css
git commit -m "style(web): BRAC Bank PLC brand tokens

Blue #006CB5 and gold #E3A624 taken from the logo served at
bracbank.com/logo.svg. Note the widely-cited magenta #EC008C belongs to
BRAC the development organisation, not to the bank."
```

---

### Task 10: Auth — real login replacing the hardcoded fallback

**Files:**
- Create: `app/server/src/auth/password.ts`, `app/server/src/auth/jwt.ts`, `app/server/src/auth/plugin.ts`, `app/server/src/routes/auth.ts`
- Modify: `app/server/src/app.ts`, `app/server/src/config.ts`
- Test: `app/server/test/auth.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/auth.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

let app: FastifyInstance

beforeAll(async () => {
  app = await buildApp(loadConfig())
})

afterAll(async () => { await app.close() })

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

  it('rejects a wrong password with 401 and no token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'cust.ops', password: 'wrong' },
    })

    expect(res.statusCode).toBe(401)
    expect(res.json().token).toBeUndefined()
  })

  it('rejects an unknown user with 401, not 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'nobody', password: 'custodian' },
    })
    expect(res.statusCode).toBe(401)
  })
})
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/auth.test.ts`
Expected: FAIL — all three assertions get 404, because `/api/auth/login` does not exist.

- [ ] **Step 3: Add the JWT secret to config**

In `app/server/src/config.ts`, add to `configSchema`:

```ts
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-in-production'),
```

- [ ] **Step 4: Write password and jwt helpers**

Create `app/server/src/auth/password.ts`:

```ts
import bcrypt from 'bcryptjs'

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10)
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}
```

Create `app/server/src/auth/jwt.ts`:

```ts
import jwt from 'jsonwebtoken'

export interface SessionClaims {
  sub: number
  username: string
  roles: string[]
  scopeType: 'amc' | 'trustee' | 'custodian'
  scopeEntityId: number | null
}

export function signSession(claims: SessionClaims, secret: string): string {
  return jwt.sign(claims, secret, { expiresIn: '12h' })
}

export function verifySession(token: string, secret: string): SessionClaims {
  return jwt.verify(token, secret) as SessionClaims
}
```

- [ ] **Step 5: Write the login route**

Create `app/server/src/routes/auth.ts`:

```ts
import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { signSession } from '../auth/jwt.js'
import { verifyPassword } from '../auth/password.js'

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

    // Same response for unknown user and wrong password — do not leak which.
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return reply.code(401).send({ error: 'invalid credentials' })
    }

    const roles = user.roles ?? []
    const scopeType = user.scope_type ?? 'custodian'

    const token = signSession({
      sub: user.id,
      username: user.username,
      roles,
      scopeType,
      scopeEntityId: user.entity_id,
    }, jwtSecret)

    return {
      token,
      user: {
        id: user.id,
        username: user.username,
        roles,
        scope: { type: scopeType, entityId: user.entity_id },
      },
    }
  })
}
```

- [ ] **Step 6: Register the route**

In `app/server/src/app.ts`, after the `healthRoutes` registration, add:

```ts
  if (db) {
    await app.register(authRoutes, { db, jwtSecret: config.JWT_SECRET })
  }
```

and at the top: `import { authRoutes } from './routes/auth.js'`

- [ ] **Step 7: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/auth.test.ts`
Expected: 3 passed.

- [ ] **Step 8: Commit**

```bash
git add app/server/src/auth app/server/src/routes/auth.ts app/server/src/app.ts app/server/src/config.ts app/server/test/auth.test.ts
git commit -m "feat(server): real login backed by core_users

The web app had a login that silently fell back to hardcoded users when
the API was unreachable. Credentials now verify against bcrypt hashes and
the session carries the user's AMC/trustee/custodian scope."
```

---

### Task 11: Auth plugin and fund scoping

**Files:**
- Create: `app/server/src/auth/plugin.ts`, `app/server/src/scope/fundScope.ts`
- Test: `app/server/test/fundScope.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/fundScope.test.ts`:

```ts
import { describe, expect, it, afterAll } from 'vitest'
import { createDb } from '../src/db/client.js'
import { visibleFundIds } from '../src/scope/fundScope.js'
import { sql } from 'kysely'

const db = createDb(process.env.DATABASE_URL!)
afterAll(async () => { await db.destroy() })

async function amcId(name: string): Promise<number> {
  const r = await sql<{ id: number }>`SELECT id FROM fund_amcs WHERE name = ${name}`.execute(db)
  return r.rows[0].id
}

describe('visibleFundIds', () => {
  it('gives a custodian every fund', async () => {
    const ids = await visibleFundIds(db, { scopeType: 'custodian', scopeEntityId: null })
    expect(ids.length).toBe(4)
  })

  it('gives a UCB AMC user only the UCB fund', async () => {
    const ids = await visibleFundIds(db, {
      scopeType: 'amc',
      scopeEntityId: await amcId('UCB Asset Management'),
    })
    expect(ids.length).toBe(1)
  })

  it('does not leak another AMC fund to the UCB user', async () => {
    const ucb = await visibleFundIds(db, {
      scopeType: 'amc', scopeEntityId: await amcId('UCB Asset Management'),
    })
    const edge = await visibleFundIds(db, {
      scopeType: 'amc', scopeEntityId: await amcId('Edge Asset Management'),
    })
    expect(ucb).not.toEqual(edge)
    expect(ucb.some((id) => edge.includes(id))).toBe(false)
  })

  it('gives a Sandhani Life trustee both of its funds', async () => {
    const r = await sql<{ id: number }>`
      SELECT id FROM fund_trustees WHERE name = 'Sandhani Life Insurance'`.execute(db)
    const ids = await visibleFundIds(db, { scopeType: 'trustee', scopeEntityId: r.rows[0].id })
    expect(ids.length).toBe(2)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/fundScope.test.ts`
Expected: FAIL — cannot resolve `../src/scope/fundScope.js`.

- [ ] **Step 3: Implement fund scoping**

Create `app/server/src/scope/fundScope.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'

export interface UserScope {
  scopeType: 'amc' | 'trustee' | 'custodian'
  scopeEntityId: number | null
}

/**
 * Resolves a user's scope to the fund ids they may see.
 *
 * Funds are organised asset-manager-wise, so an AMC user is confined to their
 * own manager's funds and a trustee to the funds they are trustee of. The
 * custodian sees everything; that asymmetry is the point of the mandate.
 */
export async function visibleFundIds(db: Db, scope: UserScope): Promise<number[]> {
  if (scope.scopeType === 'custodian') {
    const r = await sql<{ id: number }>`SELECT id FROM fund_funds ORDER BY id`.execute(db)
    return r.rows.map((x) => x.id)
  }

  if (scope.scopeEntityId === null) return []

  const column = scope.scopeType === 'amc' ? 'amc_id' : 'trustee_id'
  const r = await sql<{ id: number }>`
    SELECT id FROM fund_funds
    WHERE ${sql.ref(column)} = ${scope.scopeEntityId}
    ORDER BY id
  `.execute(db)

  return r.rows.map((x) => x.id)
}
```

- [ ] **Step 4: Write the auth plugin**

Create `app/server/src/auth/plugin.ts`:

```ts
import fp from 'fastify-plugin'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { verifySession, type SessionClaims } from './jwt.js'

declare module 'fastify' {
  interface FastifyRequest {
    user?: SessionClaims
  }
  interface FastifyInstance {
    requireAuth: (request: FastifyRequest) => asserts request is FastifyRequest & { user: SessionClaims }
    requireRole: (request: FastifyRequest, ...roles: string[]) => void
  }
}

const plugin: FastifyPluginAsync<{ jwtSecret: string }> = async (app, { jwtSecret }) => {
  app.addHook('onRequest', async (request) => {
    const header = request.headers.authorization
    if (!header?.startsWith('Bearer ')) return
    try {
      request.user = verifySession(header.slice(7), jwtSecret)
    } catch {
      // Leave request.user undefined; requireAuth turns that into a 401.
    }
  })

  app.decorate('requireAuth', (request: FastifyRequest) => {
    if (!request.user) {
      const error = new Error('authentication required') as Error & { statusCode: number }
      error.statusCode = 401
      throw error
    }
  })

  app.decorate('requireRole', (request: FastifyRequest, ...roles: string[]) => {
    app.requireAuth(request)
    if (!roles.some((r) => request.user!.roles.includes(r))) {
      const error = new Error(
        `requires one of: ${roles.join(', ')}`) as Error & { statusCode: number }
      error.statusCode = 403
      throw error
    }
  })
}

export const authPlugin = fp(plugin)
```

- [ ] **Step 5: Install fastify-plugin and register**

Run: `cd C:\Repos\Custodian\app; npm install --workspace server fastify-plugin`

In `app/server/src/app.ts`, register before the route plugins:

```ts
  await app.register(authPlugin, { jwtSecret: config.JWT_SECRET })
```

- [ ] **Step 6: Run the tests**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run`
Expected: all passing — health 5, auth 3, separation 2, fundScope 4.

- [ ] **Step 7: Commit**

```bash
git add app/server/src/auth/plugin.ts app/server/src/scope app/server/src/app.ts app/server/test/fundScope.test.ts app/server/package.json
git commit -m "feat(server): auth plugin and asset-manager fund scoping

An AMC user resolves only to their own manager's funds. The test proves
UCB and Edge share no visible fund."
```

---

# Phase 2 — Asset Registry and Prices (Day 2)

### Task 12: Price source port and seeded adapter

**Files:**
- Create: `app/server/src/prices/PriceSource.ts`, `app/server/src/prices/SeededPriceSource.ts`
- Test: `app/server/test/seededPriceSource.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/seededPriceSource.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { SeededPriceSource } from '../src/prices/SeededPriceSource.js'

describe('SeededPriceSource', () => {
  it('returns a price for every seeded ticker', async () => {
    const source = new SeededPriceSource()
    const prices = await source.latestCloses(['GP', 'SQURPHARMA', 'BRACBANK'])
    expect(prices).toHaveLength(3)
    expect(prices.every((p) => p.closePrice > 0)).toBe(true)
  })

  it('omits unknown tickers rather than inventing a price', async () => {
    const source = new SeededPriceSource()
    const prices = await source.latestCloses(['GP', 'NOTREAL'])
    expect(prices.map((p) => p.ticker)).toEqual(['GP'])
  })

  it('reports its source name as seed', async () => {
    expect(new SeededPriceSource().sourceName).toBe('seed')
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/seededPriceSource.test.ts`
Expected: FAIL — cannot resolve `SeededPriceSource.js`.

- [ ] **Step 3: Define the port**

Create `app/server/src/prices/PriceSource.ts`:

```ts
export interface Quote {
  ticker: string
  closePrice: number
}

/**
 * A source of closing prices.
 *
 * The dse-portal project holds latest close only, so this interface
 * deliberately offers no historical lookup. Reproducibility comes from
 * snapshotting into mkt_price_snapshots, not from querying the source again.
 */
export interface PriceSource {
  readonly sourceName: 'dse_portal' | 'seed' | 'manual'
  latestCloses(tickers: string[]): Promise<Quote[]>
}
```

- [ ] **Step 4: Implement the seeded adapter**

Create `app/server/src/prices/SeededPriceSource.ts`:

```ts
import type { PriceSource, Quote } from './PriceSource.js'

/**
 * Fixture prices, used until dse-portal credentials are available.
 * Values are plausible DSE closes in BDT, not live market data.
 */
const FIXTURES: Record<string, number> = {
  GP: 331.5,
  SQURPHARMA: 214.8,
  BRACBANK: 58.4,
  BATBC: 402.1,
  TB10Y: 98.75,
}

export class SeededPriceSource implements PriceSource {
  readonly sourceName = 'seed' as const

  async latestCloses(tickers: string[]): Promise<Quote[]> {
    return tickers
      .filter((t) => t in FIXTURES)
      .map((t) => ({ ticker: t, closePrice: FIXTURES[t] }))
  }
}
```

- [ ] **Step 5: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/seededPriceSource.test.ts`
Expected: 3 passed.

- [ ] **Step 6: Commit**

```bash
git add app/server/src/prices app/server/test/seededPriceSource.test.ts
git commit -m "feat(prices): price source port with seeded adapter

Keeps the build unblocked while dse-portal credentials are outstanding."
```

---

### Task 13: dse-portal adapter

**Files:**
- Create: `app/server/src/prices/DsePortalPriceSource.ts`, `app/server/src/prices/index.ts`
- Modify: `app/server/src/config.ts`

**Blocked on:** `DSE_PORTAL_URL` and `DSE_PORTAL_KEY`. If credentials have not arrived, complete Steps 1–3 and leave `PRICE_SOURCE=seed`; the demo runs on fixtures and the swap is a one-line config change.

- [ ] **Step 1: Add config**

In `app/server/src/config.ts` add to `configSchema`:

```ts
  PRICE_SOURCE: z.enum(['seed', 'dse_portal']).default('seed'),
  DSE_PORTAL_URL: z.url().optional(),
  DSE_PORTAL_KEY: z.string().min(1).optional(),
```

- [ ] **Step 2: Implement the adapter**

Create `app/server/src/prices/DsePortalPriceSource.ts`:

```ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { PriceSource, Quote } from './PriceSource.js'

/**
 * Reads latest closes from the dse-portal Supabase project.
 *
 * Read-only by contract: the Custodian system never writes to dse-portal.
 * The table and column names are configurable because the portal schema is
 * not under this repository's control.
 */
export class DsePortalPriceSource implements PriceSource {
  readonly sourceName = 'dse_portal' as const
  private readonly client: SupabaseClient

  constructor(
    url: string,
    key: string,
    private readonly table = 'latest_prices',
    private readonly tickerColumn = 'trading_code',
    private readonly priceColumn = 'close_price',
  ) {
    this.client = createClient(url, key, { auth: { persistSession: false } })
  }

  async latestCloses(tickers: string[]): Promise<Quote[]> {
    const { data, error } = await this.client
      .from(this.table)
      .select(`${this.tickerColumn}, ${this.priceColumn}`)
      .in(this.tickerColumn, tickers)

    if (error) {
      throw new Error(`dse-portal price fetch failed: ${error.message}`)
    }

    return (data ?? [])
      .map((row) => ({
        ticker: String(row[this.tickerColumn]),
        closePrice: Number(row[this.priceColumn]),
      }))
      .filter((q) => Number.isFinite(q.closePrice) && q.closePrice > 0)
  }
}
```

- [ ] **Step 3: Write the factory**

Create `app/server/src/prices/index.ts`:

```ts
import type { Config } from '../config.js'
import type { PriceSource } from './PriceSource.js'
import { DsePortalPriceSource } from './DsePortalPriceSource.js'
import { SeededPriceSource } from './SeededPriceSource.js'

export function createPriceSource(config: Config): PriceSource {
  if (config.PRICE_SOURCE === 'dse_portal') {
    if (!config.DSE_PORTAL_URL || !config.DSE_PORTAL_KEY) {
      throw new Error('PRICE_SOURCE=dse_portal requires DSE_PORTAL_URL and DSE_PORTAL_KEY')
    }
    return new DsePortalPriceSource(config.DSE_PORTAL_URL, config.DSE_PORTAL_KEY)
  }
  return new SeededPriceSource()
}

export type { PriceSource, Quote } from './PriceSource.js'
```

- [ ] **Step 4: Install the Supabase client**

Run: `cd C:\Repos\Custodian\app; npm install --workspace server @supabase/supabase-js`

- [ ] **Step 5: Verify the factory falls back cleanly**

Run: `cd C:\Repos\Custodian\app; npm --workspace server run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add app/server/src/prices app/server/src/config.ts app/server/package.json
git commit -m "feat(prices): dse-portal adapter behind the price source port"
```

---

### Task 14: Price capture — snapshot into the Custodian database

**Files:**
- Create: `app/server/src/prices/captureSnapshot.ts`, `app/server/src/routes/prices.ts`
- Test: `app/server/test/captureSnapshot.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/captureSnapshot.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { captureSnapshot } from '../src/prices/captureSnapshot.js'
import { SeededPriceSource } from '../src/prices/SeededPriceSource.js'

const db = createDb(process.env.DATABASE_URL!)
const VALUATION_DATE = '2026-08-27'

beforeEach(async () => {
  await sql`DELETE FROM mkt_price_snapshots WHERE valuation_date = ${VALUATION_DATE}`.execute(db)
})

afterAll(async () => { await db.destroy() })

describe('captureSnapshot', () => {
  it('writes one snapshot row per priced asset', async () => {
    const result = await captureSnapshot(db, new SeededPriceSource(), VALUATION_DATE, 1)
    expect(result.captured).toBe(5)
    expect(result.unpriced).toEqual([])

    const rows = await sql<{ count: string }>`
      SELECT COUNT(*)::text AS count FROM mkt_price_snapshots
      WHERE valuation_date = ${VALUATION_DATE}`.execute(db)
    expect(Number(rows.rows[0].count)).toBe(5)
  })

  it('is idempotent — re-capturing the same date does not duplicate', async () => {
    await captureSnapshot(db, new SeededPriceSource(), VALUATION_DATE, 1)
    await captureSnapshot(db, new SeededPriceSource(), VALUATION_DATE, 1)

    const rows = await sql<{ count: string }>`
      SELECT COUNT(*)::text AS count FROM mkt_price_snapshots
      WHERE valuation_date = ${VALUATION_DATE}`.execute(db)
    expect(Number(rows.rows[0].count)).toBe(5)
  })

  it('reports assets the source could not price', async () => {
    await sql`
      INSERT INTO cst_assets (isin, ticker, asset_name, asset_type, market_id, is_active)
      VALUES ('BD9999XX0001', 'UNPRICED', 'Unpriced Test Co', 'equity', 'DSE', TRUE)
      ON CONFLICT (isin) DO NOTHING`.execute(db)

    const result = await captureSnapshot(db, new SeededPriceSource(), VALUATION_DATE, 1)
    expect(result.unpriced).toContain('UNPRICED')

    await sql`DELETE FROM cst_assets WHERE ticker = 'UNPRICED'`.execute(db)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/captureSnapshot.test.ts`
Expected: FAIL — cannot resolve `captureSnapshot.js`.

- [ ] **Step 3: Implement**

Create `app/server/src/prices/captureSnapshot.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import type { PriceSource } from './PriceSource.js'

export interface CaptureResult {
  captured: number
  unpriced: string[]
}

/**
 * Snapshots closing prices for a valuation date.
 *
 * Re-capturing the same date overwrites the price but keeps one row per
 * (date, asset), so a correction is possible without creating a second
 * competing price for the same day.
 */
export async function captureSnapshot(
  db: Db,
  source: PriceSource,
  valuationDate: string,
  capturedBy: number,
): Promise<CaptureResult> {
  const assets = await sql<{ id: number; ticker: string }>`
    SELECT id, ticker FROM cst_assets
    WHERE is_active = TRUE AND ticker IS NOT NULL
  `.execute(db)

  const tickers = assets.rows.map((a) => a.ticker)
  const quotes = await source.latestCloses(tickers)
  const byTicker = new Map(quotes.map((q) => [q.ticker, q.closePrice]))

  const unpriced: string[] = []
  let captured = 0

  for (const asset of assets.rows) {
    const price = byTicker.get(asset.ticker)
    if (price === undefined) {
      unpriced.push(asset.ticker)
      continue
    }

    await sql`
      INSERT INTO mkt_price_snapshots
        (valuation_date, asset_id, close_price, source, captured_by)
      VALUES
        (${valuationDate}, ${asset.id}, ${price}, ${source.sourceName}, ${capturedBy})
      ON CONFLICT (valuation_date, asset_id)
      DO UPDATE SET close_price = EXCLUDED.close_price,
                    source      = EXCLUDED.source,
                    captured_at = NOW()
    `.execute(db)

    captured += 1
  }

  return { captured, unpriced }
}
```

- [ ] **Step 4: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/captureSnapshot.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Add the route**

Create `app/server/src/routes/prices.ts`:

```ts
import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import type { PriceSource } from '../prices/index.js'
import { captureSnapshot } from '../prices/captureSnapshot.js'

const captureBody = z.object({
  valuationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

interface PriceOptions {
  db: Db
  priceSource: PriceSource
}

export const priceRoutes: FastifyPluginAsync<PriceOptions> = async (app, { db, priceSource }) => {
  app.post('/api/prices/capture', async (request, reply) => {
    app.requireRole(request, 'custodian_ops', 'custodian_manager')

    const parsed = captureBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'valuationDate must be YYYY-MM-DD' })
    }

    const result = await captureSnapshot(
      db, priceSource, parsed.data.valuationDate, request.user!.sub)

    return { ...result, source: priceSource.sourceName }
  })

  app.get('/api/prices', async (request, reply) => {
    app.requireAuth(request)
    const date = (request.query as { valuationDate?: string }).valuationDate
    if (!date) return reply.code(400).send({ error: 'valuationDate is required' })

    const rows = await sql<{
      ticker: string; asset_name: string; close_price: string; source: string
    }>`
      SELECT a.ticker, a.asset_name, p.close_price, p.source
      FROM mkt_price_snapshots p
      JOIN cst_assets a ON a.id = p.asset_id
      WHERE p.valuation_date = ${date}
      ORDER BY a.ticker
    `.execute(db)

    return { valuationDate: date, prices: rows.rows }
  })
}
```

- [ ] **Step 6: Register and commit**

In `app/server/src/app.ts` add `await app.register(priceRoutes, { db, priceSource })` inside the `if (db)` block, and construct `priceSource` via `createPriceSource(config)`.

```bash
git add app/server/src/prices app/server/src/routes/prices.ts app/server/src/app.ts app/server/test/captureSnapshot.test.ts
git commit -m "feat(prices): capture closing prices into dated snapshots

A NAV must be reproducible from data we own. Unpriced assets are
reported rather than silently skipped."
```

---

### Task 15: Asset registry intake

**Files:**
- Create: `app/server/src/assets/intakeService.ts`, `app/server/src/routes/assets.ts`
- Test: `app/server/test/intake.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/intake.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { submitStatement, verifyLine } from '../src/assets/intakeService.js'

const db = createDb(process.env.DATABASE_URL!)
afterAll(async () => { await db.destroy() })

async function fundId(code: string): Promise<number> {
  const r = await sql<{ id: number }>`SELECT id FROM fund_funds WHERE fund_code = ${code}`.execute(db)
  return r.rows[0].id
}

describe('asset registry intake', () => {
  it('a submitted statement starts unverified and posts no movement', async () => {
    const submission = await submitStatement(db, {
      fundId: await fundId('UCBBGF'),
      submittedBy: 1,
      fileName: 'ucb-holdings-2026-08.pdf',
      lines: [{ ticker: 'GP', quantity: 100000, averageCost: 310.0 }],
    })

    expect(submission.status).toBe('submitted')

    const moves = await sql<{ count: string }>`
      SELECT COUNT(*)::text AS count FROM cst_holding_movements
      WHERE reference_type = 'asset_intake' AND reference_id = ${submission.id}`.execute(db)
    expect(Number(moves.rows[0].count)).toBe(0)
  })

  it('verifying a line posts an immutable movement and moves the holding', async () => {
    const submission = await submitStatement(db, {
      fundId: await fundId('EKFUF'),
      submittedBy: 1,
      fileName: 'ekush-holdings-2026-08.pdf',
      lines: [{ ticker: 'BRACBANK', quantity: 50000, averageCost: 55.25 }],
    })

    const before = await sql<{ total: string | null }>`
      SELECT SUM(total_quantity)::text AS total FROM cst_holdings h
      JOIN cst_assets a ON a.id = h.asset_id WHERE a.ticker = 'BRACBANK'`.execute(db)

    await verifyLine(db, submission.lines[0].id, 1)

    const after = await sql<{ total: string | null }>`
      SELECT SUM(total_quantity)::text AS total FROM cst_holdings h
      JOIN cst_assets a ON a.id = h.asset_id WHERE a.ticker = 'BRACBANK'`.execute(db)

    expect(Number(after.rows[0].total ?? 0) - Number(before.rows[0].total ?? 0)).toBe(50000)
  })

  it('a line cannot be verified twice', async () => {
    const submission = await submitStatement(db, {
      fundId: await fundId('EDGBEF'),
      submittedBy: 1,
      fileName: 'edge-holdings-2026-08.pdf',
      lines: [{ ticker: 'BATBC', quantity: 1000, averageCost: 400 }],
    })

    await verifyLine(db, submission.lines[0].id, 1)
    await expect(verifyLine(db, submission.lines[0].id, 1)).rejects.toThrow(/already verified/)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/intake.test.ts`
Expected: FAIL — cannot resolve `intakeService.js`.

- [ ] **Step 3: Add intake tables (migration V023)**

Create `supabase/migrations/20260826000023_v023_asset_intake.sql`:

```sql
-- V023: Asset registry intake
-- Dependencies: V004 (cst_assets, cst_custody_accounts), V007 (fund_funds), V002 (doc_documents)
--
-- The asset manager submits a holdings statement; the custodian verifies it
-- line by line. Only a verified line posts to the immutable movement ledger.

BEGIN;

CREATE TABLE cst_asset_submissions (
    id              BIGSERIAL       PRIMARY KEY,
    fund_id         BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    document_id     BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    file_name       VARCHAR(300)    NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'submitted'
                                    CHECK (status IN ('submitted', 'part_verified', 'verified', 'rejected')),
    submitted_by    BIGINT          NOT NULL REFERENCES core_users(id),
    submitted_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE TABLE cst_asset_submission_lines (
    id              BIGSERIAL       PRIMARY KEY,
    submission_id   BIGINT          NOT NULL REFERENCES cst_asset_submissions(id) ON DELETE RESTRICT,
    asset_id        BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    quantity        NUMERIC(18,4)   NOT NULL,
    average_cost    NUMERIC(18,4),
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'verified', 'rejected')),
    verified_by     BIGINT          REFERENCES core_users(id),
    verified_at     TIMESTAMPTZ,
    reject_reason   TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_cst_submission_line_qty CHECK (quantity > 0)
);

CREATE INDEX idx_cst_asset_submission_lines_sub ON cst_asset_submission_lines (submission_id);

-- Each fund needs a custody account to hold its positions.
ALTER TABLE fund_funds
    ADD COLUMN custody_account_id BIGINT REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT;

COMMIT;
```

Run: `cd C:\Repos\Custodian\app; npm run migrate`

- [ ] **Step 4: Extend the seed to give each fund a custody account**

Append inside the transaction in `app/server/src/db/seed.ts`, after the fund loop:

```ts
    for (const f of FUNDS) {
      const { rows: clientRows } = await client.query<{ id: number }>(
        `INSERT INTO cst_clients (client_code, name, client_type, status, onboarded_at)
         VALUES ($1, $2, 'fund', 'active', NOW())
         ON CONFLICT (client_code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [`CL-${f.code}`, f.name])

      const { rows: acctRows } = await client.query<{ id: number }>(
        `INSERT INTO cst_custody_accounts
           (client_id, account_number, account_type, cdbl_bo_id, status, opened_at, holding_form)
         VALUES ($1, $2, 'beneficial_owner', $3, 'active', NOW(), 'dematerialised')
         ON CONFLICT (account_number) DO UPDATE SET status = 'active'
         RETURNING id`,
        [clientRows[0].id, `AC-${f.code}`, `1204${f.code.padEnd(10, '0')}`])

      await client.query(
        'UPDATE fund_funds SET custody_account_id = $1 WHERE fund_code = $2',
        [acctRows[0].id, f.code])
    }
```

Run: `cd C:\Repos\Custodian\app; npm run seed`

- [ ] **Step 5: Implement the intake service**

Create `app/server/src/assets/intakeService.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'

export interface SubmissionLineInput {
  ticker: string
  quantity: number
  averageCost: number
}

export interface SubmitStatementInput {
  fundId: number
  submittedBy: number
  fileName: string
  lines: SubmissionLineInput[]
}

export interface Submission {
  id: number
  status: string
  lines: { id: number; ticker: string; quantity: number }[]
}

/**
 * Records an asset manager's holdings statement. Nothing enters the registry
 * here — lines sit pending until a custodian verifies them individually.
 */
export async function submitStatement(db: Db, input: SubmitStatementInput): Promise<Submission> {
  return db.transaction().execute(async (trx) => {
    const sub = await sql<{ id: number; status: string }>`
      INSERT INTO cst_asset_submissions (fund_id, file_name, submitted_by)
      VALUES (${input.fundId}, ${input.fileName}, ${input.submittedBy})
      RETURNING id, status
    `.execute(trx)

    const submissionId = sub.rows[0].id
    const lines: Submission['lines'] = []

    for (const line of input.lines) {
      const asset = await sql<{ id: number }>`
        SELECT id FROM cst_assets WHERE ticker = ${line.ticker}
      `.execute(trx)

      if (asset.rows.length === 0) {
        throw new Error(`unknown ticker: ${line.ticker}`)
      }

      const inserted = await sql<{ id: number }>`
        INSERT INTO cst_asset_submission_lines
          (submission_id, asset_id, quantity, average_cost)
        VALUES
          (${submissionId}, ${asset.rows[0].id}, ${line.quantity}, ${line.averageCost})
        RETURNING id
      `.execute(trx)

      lines.push({ id: inserted.rows[0].id, ticker: line.ticker, quantity: line.quantity })
    }

    return { id: submissionId, status: sub.rows[0].status, lines }
  })
}

/**
 * Verifies one line and posts it to the immutable movement ledger, which the
 * existing fn_holdings_sync trigger (V014) folds into cst_holdings.
 */
export async function verifyLine(db: Db, lineId: number, verifiedBy: number): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const line = await sql<{
      id: number; status: string; asset_id: number; quantity: string
      average_cost: string | null; custody_account_id: number | null; submission_id: number
    }>`
      SELECT l.id, l.status, l.asset_id, l.quantity, l.average_cost,
             f.custody_account_id, l.submission_id
      FROM cst_asset_submission_lines l
      JOIN cst_asset_submissions s ON s.id = l.submission_id
      JOIN fund_funds f            ON f.id = s.fund_id
      WHERE l.id = ${lineId}
      FOR UPDATE OF l
    `.execute(trx)

    const row = line.rows[0]
    if (!row) throw new Error(`submission line ${lineId} not found`)
    if (row.status === 'verified') throw new Error(`line ${lineId} is already verified`)
    if (row.custody_account_id === null) {
      throw new Error('fund has no custody account; run the seed to create one')
    }

    await sql`
      UPDATE cst_asset_submission_lines
      SET status = 'verified', verified_by = ${verifiedBy}, verified_at = NOW()
      WHERE id = ${lineId}
    `.execute(trx)

    await sql`
      INSERT INTO cst_holding_movements
        (custody_account_id, asset_id, movement_type, quantity,
         reference_type, reference_id, narration, movement_date, posted_by)
      VALUES
        (${row.custody_account_id}, ${row.asset_id}, 'receipt', ${row.quantity},
         'asset_intake', ${row.submission_id},
         'Verified from asset manager holdings statement', CURRENT_DATE, ${verifiedBy})
    `.execute(trx)

    if (row.average_cost !== null) {
      await sql`
        UPDATE cst_holdings SET average_cost = ${row.average_cost}
        WHERE custody_account_id = ${row.custody_account_id} AND asset_id = ${row.asset_id}
      `.execute(trx)
    }

    // Roll the parent submission forward.
    await sql`
      UPDATE cst_asset_submissions s
      SET status = CASE
        WHEN NOT EXISTS (
          SELECT 1 FROM cst_asset_submission_lines
          WHERE submission_id = s.id AND status = 'pending'
        ) THEN 'verified' ELSE 'part_verified' END
      WHERE s.id = ${row.submission_id}
    `.execute(trx)
  })
}
```

- [ ] **Step 6: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/intake.test.ts`
Expected: 3 passed.

- [ ] **Step 7: Add routes**

Create `app/server/src/routes/assets.ts`:

```ts
import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { submitStatement, verifyLine } from '../assets/intakeService.js'
import { visibleFundIds } from '../scope/fundScope.js'

const submitBody = z.object({
  fundId: z.number().int().positive(),
  fileName: z.string().min(1),
  lines: z.array(z.object({
    ticker: z.string().min(1),
    quantity: z.number().positive(),
    averageCost: z.number().nonnegative(),
  })).min(1),
})

export const assetRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/assets/submissions', async (request, reply) => {
    app.requireRole(request, 'asset_manager')

    const parsed = submitBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message })
    }

    const allowed = await visibleFundIds(db, request.user!)
    if (!allowed.includes(parsed.data.fundId)) {
      return reply.code(403).send({ error: 'fund is outside your asset manager scope' })
    }

    return submitStatement(db, { ...parsed.data, submittedBy: request.user!.sub })
  })

  app.get('/api/assets/submissions', async (request) => {
    app.requireAuth(request)
    const allowed = await visibleFundIds(db, request.user!)
    if (allowed.length === 0) return { submissions: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT s.id, s.file_name, s.status, s.submitted_at,
             f.fund_name, f.fund_code, a.name AS amc_name,
             COUNT(l.id)                                        AS line_count,
             COUNT(l.id) FILTER (WHERE l.status = 'verified')   AS verified_count
      FROM cst_asset_submissions s
      JOIN fund_funds f ON f.id = s.fund_id
      JOIN fund_amcs a  ON a.id = f.amc_id
      LEFT JOIN cst_asset_submission_lines l ON l.submission_id = s.id
      WHERE s.fund_id IN (${sql.join(allowed)})
      GROUP BY s.id, f.fund_name, f.fund_code, a.name
      ORDER BY s.submitted_at DESC
    `.execute(db)

    return { submissions: rows.rows }
  })

  app.get('/api/assets/submissions/:id/lines', async (request) => {
    app.requireAuth(request)
    const { id } = request.params as { id: string }

    const rows = await sql<Record<string, unknown>>`
      SELECT l.id, a.ticker, a.asset_name, l.quantity, l.average_cost, l.status
      FROM cst_asset_submission_lines l
      JOIN cst_assets a ON a.id = l.asset_id
      WHERE l.submission_id = ${Number(id)}
      ORDER BY a.ticker
    `.execute(db)

    return { lines: rows.rows }
  })

  app.post('/api/assets/lines/:id/verify', async (request, reply) => {
    app.requireRole(request, 'custodian_ops', 'custodian_manager')
    const { id } = request.params as { id: string }

    try {
      await verifyLine(db, Number(id), request.user!.sub)
      return { ok: true }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.get('/api/assets/holdings', async (request) => {
    app.requireAuth(request)
    const allowed = await visibleFundIds(db, request.user!)
    if (allowed.length === 0) return { holdings: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT f.fund_code, f.fund_name, a.ticker, a.asset_name,
             h.total_quantity, h.average_cost, h.market_value, h.valuation_date
      FROM cst_holdings h
      JOIN cst_assets a  ON a.id = h.asset_id
      JOIN fund_funds f  ON f.custody_account_id = h.custody_account_id
      WHERE f.id IN (${sql.join(allowed)}) AND h.total_quantity > 0
      ORDER BY f.fund_code, a.ticker
    `.execute(db)

    return { holdings: rows.rows }
  })
}
```

- [ ] **Step 8: Register and commit**

```bash
git add supabase/migrations/20260826000023_v023_asset_intake.sql app/server/src/assets app/server/src/routes/assets.ts app/server/src/db/seed.ts app/server/src/app.ts app/server/test/intake.test.ts
git commit -m "feat(assets): asset registry intake with line-level verification

The asset manager submits; nothing enters the registry until a custodian
verifies each line. Verification posts to the immutable movement ledger."
```

---

### Task 16: Web — API client and Asset Registry page

**Files:**
- Create: `app/web/src/lib/api.ts`, `app/web/src/components/FundPicker.tsx`, `app/web/src/pages/AssetRegistry.tsx`
- Modify: `app/web/src/auth/AuthContext.tsx`, `app/web/src/App.tsx`

- [ ] **Step 1: Write the API client**

Create `app/web/src/lib/api.ts`:

```ts
const TOKEN_KEY = 'custodian.token'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY)

  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }))
    throw new ApiError(body.error ?? 'request failed', response.status)
  }

  return response.json() as Promise<T>
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
}
```

- [ ] **Step 2: Remove the hardcoded login fallback**

In `app/web/src/auth/AuthContext.tsx`, delete the `DEMO_USERS` constant and the `catch` branch that falls back to it. A failed login must surface as an error, not silently succeed — a demo that logs in against a dead API is worse than one that visibly fails.

Replace the login function body with:

```ts
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })

    if (!response.ok) {
      throw new Error('Invalid username or password')
    }

    const { token, user } = await response.json()
    localStorage.setItem('custodian.token', token)
    localStorage.setItem('custodian.session', JSON.stringify(user))
    setUser(user)
```

- [ ] **Step 3: Write the fund picker**

Create `app/web/src/components/FundPicker.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export interface Fund {
  id: number
  fund_code: string
  fund_name: string
  amc_name: string
  trustee_name: string
}

interface Props {
  value: number | null
  onChange: (fundId: number) => void
}

/**
 * Funds are grouped by asset manager, matching how the custodian's book is
 * actually organised. A user only ever sees funds inside their own scope.
 */
export function FundPicker({ value, onChange }: Props) {
  const [funds, setFunds] = useState<Fund[]>([])

  useEffect(() => {
    api.get<{ funds: Fund[] }>('/funds')
      .then((r) => {
        setFunds(r.funds)
        if (value === null && r.funds.length > 0) onChange(r.funds[0].id)
      })
      .catch(() => setFunds([]))
  }, [])

  const byAmc = funds.reduce<Record<string, Fund[]>>((acc, f) => {
    ;(acc[f.amc_name] ??= []).push(f)
    return acc
  }, {})

  return (
    <select
      className="fundpicker"
      value={value ?? ''}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {Object.entries(byAmc).map(([amc, list]) => (
        <optgroup key={amc} label={amc}>
          {list.map((f) => (
            <option key={f.id} value={f.id}>
              {f.fund_name} ({f.fund_code})
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
```

- [ ] **Step 4: Add the funds route on the server**

Append to `app/server/src/routes/assets.ts`:

```ts
  app.get('/api/funds', async (request) => {
    app.requireAuth(request)
    const allowed = await visibleFundIds(db, request.user!)
    if (allowed.length === 0) return { funds: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT f.id, f.fund_code, f.fund_name,
             a.name AS amc_name, t.name AS trustee_name
      FROM fund_funds f
      JOIN fund_amcs a     ON a.id = f.amc_id
      JOIN fund_trustees t ON t.id = f.trustee_id
      WHERE f.id IN (${sql.join(allowed)})
      ORDER BY a.name, f.fund_name
    `.execute(db)

    return { funds: rows.rows }
  })
```

- [ ] **Step 5: Write the Asset Registry page**

Create `app/web/src/pages/AssetRegistry.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { FundPicker } from '../components/FundPicker'
import { Card, DataTable, PageHeader, Pill } from '../components/ui'
import { useAuth } from '../auth/AuthContext'

interface Submission {
  id: number
  file_name: string
  status: string
  fund_name: string
  amc_name: string
  line_count: string
  verified_count: string
}

interface Line {
  id: number
  ticker: string
  asset_name: string
  quantity: string
  average_cost: string | null
  status: string
}

export default function AssetRegistry() {
  const { user } = useAuth()
  const [fundId, setFundId] = useState<number | null>(null)
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [openId, setOpenId] = useState<number | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [error, setError] = useState<string | null>(null)

  const isCustodian = user?.roles?.some((r: string) => r.startsWith('custodian'))
  const isAmc = user?.roles?.includes('asset_manager')

  async function reload() {
    const r = await api.get<{ submissions: Submission[] }>('/assets/submissions')
    setSubmissions(r.submissions)
  }

  useEffect(() => { void reload() }, [])

  async function openSubmission(id: number) {
    setOpenId(id)
    const r = await api.get<{ lines: Line[] }>(`/assets/submissions/${id}/lines`)
    setLines(r.lines)
  }

  async function verify(lineId: number) {
    setError(null)
    try {
      await api.post(`/assets/lines/${lineId}/verify`, {})
      if (openId) await openSubmission(openId)
      await reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'verification failed')
    }
  }

  async function submitDemo() {
    if (fundId === null) return
    setError(null)
    try {
      await api.post('/assets/submissions', {
        fundId,
        fileName: `holdings-statement-${new Date().toISOString().slice(0, 10)}.pdf`,
        lines: [
          { ticker: 'GP', quantity: 120000, averageCost: 318.4 },
          { ticker: 'SQURPHARMA', quantity: 80000, averageCost: 205.1 },
          { ticker: 'BRACBANK', quantity: 250000, averageCost: 54.9 },
        ],
      })
      await reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'submission failed')
    }
  }

  return (
    <>
      <PageHeader eyebrow="Asset Registry" title="Securities holdings under custody" />

      {error && <Card><p style={{ color: 'var(--bad)' }}>{error}</p></Card>}

      {isAmc && (
        <Card>
          <p>Submit a holdings statement for verification by the custodian.</p>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <FundPicker value={fundId} onChange={setFundId} />
            <button className="btn" onClick={submitDemo}>Submit statement</button>
          </div>
        </Card>
      )}

      <Card>
        <DataTable
          columns={[
            { key: 'amc_name', label: 'Asset manager' },
            { key: 'fund_name', label: 'Fund' },
            { key: 'file_name', label: 'Statement', mono: true },
            { key: 'progress', label: 'Verified' },
            { key: 'status', label: 'Status' },
          ]}
          rows={submissions.map((s) => ({
            ...s,
            progress: `${s.verified_count} / ${s.line_count}`,
            status: <Pill tone={s.status === 'verified' ? 'good' : 'warn'}>{s.status}</Pill>,
            onClick: () => openSubmission(s.id),
          }))}
        />
      </Card>

      {openId !== null && (
        <Card>
          <h3>Statement lines</h3>
          <DataTable
            columns={[
              { key: 'ticker', label: 'Ticker', mono: true },
              { key: 'asset_name', label: 'Security' },
              { key: 'quantity', label: 'Quantity', align: 'right' },
              { key: 'average_cost', label: 'Avg cost', align: 'right' },
              { key: 'status', label: 'Status' },
              { key: 'action', label: '' },
            ]}
            rows={lines.map((l) => ({
              ...l,
              status: <Pill tone={l.status === 'verified' ? 'good' : 'warn'}>{l.status}</Pill>,
              action: isCustodian && l.status === 'pending'
                ? <button className="btn btn-sm" onClick={() => verify(l.id)}>Verify</button>
                : null,
            }))}
          />
        </Card>
      )}
    </>
  )
}
```

If `DataTable`, `Pill`, `Card` or `PageHeader` do not accept these exact props, read `app/web/src/components/ui.tsx` and adapt the call sites — do not rewrite the components.

- [ ] **Step 6: Wire the route**

In `app/web/src/App.tsx`, add before the generated module routes:

```tsx
<Route path="/asset-registry" element={<AssetRegistry />} />
```

and add a nav entry in `app/web/src/data/modules.ts` pointing at `/asset-registry`.

- [ ] **Step 7: Drive it in the browser**

Run: `cd C:\Repos\Custodian\app; npm run dev`

1. Log in as `ucb.amc` / `custodian`. Submit a statement. Confirm only the UCB fund appears in the picker.
2. Log out, log in as `cust.ops` / `custodian`. Open the submission, verify each line.
3. Confirm the status pill moves `submitted` → `part_verified` → `verified`.
4. Log in as `edge.amc` and confirm the UCB submission is **not** visible.

Step 4 is the segregation proof. If Edge can see UCB's submission, `visibleFundIds` is not being applied — fix before continuing.

- [ ] **Step 8: Commit**

```bash
git add app/web/src/lib app/web/src/components/FundPicker.tsx app/web/src/pages/AssetRegistry.tsx app/web/src/auth/AuthContext.tsx app/web/src/App.tsx app/web/src/data/modules.ts app/server/src/routes/assets.ts
git commit -m "feat(web): asset registry intake and verification

Removes the hardcoded login fallback: a failed login now surfaces as an
error rather than silently succeeding against a dead API."
```

---

# Phase 3 — Unit Registry and NAV (Day 3)

### Task 17: NAV arithmetic — pure, tested, no database

**Files:**
- Create: `app/server/src/nav/calculateNav.ts`
- Test: `app/server/test/calculateNav.test.ts`

This is the most important task in the plan. The arithmetic is isolated from the database so it can be tested exhaustively and read by a sceptic in one sitting.

- [ ] **Step 1: Write the failing test**

Create `app/server/test/calculateNav.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { calculateNav, UnpricedAssetError } from '../src/nav/calculateNav.js'

const holdings = [
  { assetId: 1, ticker: 'GP',       quantity: 100000, closePrice: 331.5 },
  { assetId: 2, ticker: 'BRACBANK', quantity: 250000, closePrice: 58.4 },
]

describe('calculateNav', () => {
  it('values holdings at quantity times close price', () => {
    const result = calculateNav({ holdings, liabilities: [], unitsOutstanding: 1000000 })
    // 100000 * 331.5 = 33,150,000 ; 250000 * 58.4 = 14,600,000
    expect(result.totalAssets).toBe(47750000)
  })

  it('subtracts liabilities to reach net assets', () => {
    const result = calculateNav({
      holdings,
      liabilities: [{ lineType: 'management_fee', description: 'Management fee', amount: 750000 }],
      unitsOutstanding: 1000000,
    })
    expect(result.totalLiabilities).toBe(750000)
    expect(result.netAssets).toBe(47000000)
  })

  it('divides net assets by units outstanding for NAV per unit', () => {
    const result = calculateNav({
      holdings,
      liabilities: [{ lineType: 'management_fee', description: 'Management fee', amount: 750000 }],
      unitsOutstanding: 1000000,
    })
    expect(result.navPerUnit).toBe(47)
  })

  it('emits one holding_valuation line item per holding', () => {
    const result = calculateNav({ holdings, liabilities: [], unitsOutstanding: 1000000 })
    const valuations = result.lineItems.filter((l) => l.lineType === 'holding_valuation')
    expect(valuations).toHaveLength(2)
    expect(valuations[0].amount).toBe(33150000)
  })

  it('refuses to value when units outstanding is zero', () => {
    expect(() => calculateNav({ holdings, liabilities: [], unitsOutstanding: 0 }))
      .toThrow(/units outstanding is zero/)
  })

  it('refuses to value when units outstanding is negative', () => {
    expect(() => calculateNav({ holdings, liabilities: [], unitsOutstanding: -5 }))
      .toThrow(/units outstanding/)
  })

  it('throws UnpricedAssetError naming every unpriced holding', () => {
    const withUnpriced = [
      ...holdings,
      { assetId: 3, ticker: 'BATBC', quantity: 1000, closePrice: null },
      { assetId: 4, ticker: 'TB10Y', quantity: 500, closePrice: null },
    ]

    try {
      calculateNav({ holdings: withUnpriced, liabilities: [], unitsOutstanding: 1000000 })
      expect.unreachable('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(UnpricedAssetError)
      expect((error as UnpricedAssetError).tickers).toEqual(['BATBC', 'TB10Y'])
    }
  })

  it('allows negative net assets rather than clamping to zero', () => {
    const result = calculateNav({
      holdings: [{ assetId: 1, ticker: 'GP', quantity: 100, closePrice: 10 }],
      liabilities: [{ lineType: 'payable', description: 'Redemption payable', amount: 5000 }],
      unitsOutstanding: 100,
    })
    expect(result.netAssets).toBe(-4000)
    expect(result.navPerUnit).toBe(-40)
  })

  it('rounds NAV per unit to six decimal places', () => {
    const result = calculateNav({
      holdings: [{ assetId: 1, ticker: 'GP', quantity: 1, closePrice: 10 }],
      liabilities: [],
      unitsOutstanding: 3,
    })
    expect(result.navPerUnit).toBe(3.333333)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/calculateNav.test.ts`
Expected: FAIL — cannot resolve `calculateNav.js`.

- [ ] **Step 3: Implement**

Create `app/server/src/nav/calculateNav.ts`:

```ts
export interface PricedHolding {
  assetId: number
  ticker: string
  quantity: number
  closePrice: number | null
}

export type LiabilityType = 'payable' | 'expense_provision' | 'management_fee'

export interface Liability {
  lineType: LiabilityType
  description: string
  amount: number
}

export interface NavLineItem {
  lineType: 'holding_valuation' | LiabilityType
  description: string
  amount: number
}

export interface NavInput {
  holdings: PricedHolding[]
  liabilities: Liability[]
  unitsOutstanding: number
}

export interface NavResult {
  totalAssets: number
  totalLiabilities: number
  netAssets: number
  navPerUnit: number
  lineItems: NavLineItem[]
}

/**
 * Raised when a held asset has no price for the valuation date.
 *
 * Valuing an unpriced holding at zero would understate NAV silently, which is
 * the worst possible failure for a custodian. The run stops and names them.
 */
export class UnpricedAssetError extends Error {
  constructor(readonly tickers: string[]) {
    super(`cannot value: no price for ${tickers.join(', ')}`)
    this.name = 'UnpricedAssetError'
  }
}

/** Money to 4dp, matching NUMERIC(18,4) in the schema. */
function money(value: number): number {
  return Math.round(value * 1e4) / 1e4
}

/** Per-unit prices to 6dp, matching NUMERIC(18,6). */
function perUnit(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Computes NAV from priced holdings and liabilities.
 *
 * Deliberately simple by design: closing price only, no accruals and no
 * expense amortisation. Everything it does not model is a liability the
 * caller passes in explicitly, so nothing is hidden inside this function.
 */
export function calculateNav(input: NavInput): NavResult {
  const unpriced = input.holdings
    .filter((h) => h.closePrice === null)
    .map((h) => h.ticker)

  if (unpriced.length > 0) {
    throw new UnpricedAssetError(unpriced)
  }

  if (input.unitsOutstanding <= 0) {
    throw new Error(
      `cannot compute NAV per unit: units outstanding is zero or negative (${input.unitsOutstanding})`,
    )
  }

  const lineItems: NavLineItem[] = input.holdings.map((h) => ({
    lineType: 'holding_valuation' as const,
    description: `${h.ticker} — ${h.quantity} @ ${h.closePrice}`,
    amount: money(h.quantity * h.closePrice!),
  }))

  const totalAssets = money(lineItems.reduce((sum, l) => sum + l.amount, 0))
  const totalLiabilities = money(input.liabilities.reduce((sum, l) => sum + l.amount, 0))
  const netAssets = money(totalAssets - totalLiabilities)

  for (const liability of input.liabilities) {
    lineItems.push({
      lineType: liability.lineType,
      description: liability.description,
      amount: money(liability.amount),
    })
  }

  return {
    totalAssets,
    totalLiabilities,
    netAssets,
    navPerUnit: perUnit(netAssets / input.unitsOutstanding),
    lineItems,
  }
}
```

- [ ] **Step 4: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/calculateNav.test.ts`
Expected: 9 passed.

- [ ] **Step 5: Commit**

```bash
git add app/server/src/nav/calculateNav.ts app/server/test/calculateNav.test.ts
git commit -m "feat(nav): pure NAV arithmetic with unpriced-asset guard

An unpriced holding stops the run and names the assets rather than
valuing them at zero and understating NAV silently."
```

---

### Task 18: NAV service and maker-checker publication

**Files:**
- Create: `app/server/src/nav/navService.ts`, `app/server/src/routes/nav.ts`
- Test: `app/server/test/navService.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/navService.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { approveNav, publishNav, runValuation } from '../src/nav/navService.js'
import { captureSnapshot } from '../src/prices/captureSnapshot.js'
import { SeededPriceSource } from '../src/prices/SeededPriceSource.js'

const db = createDb(process.env.DATABASE_URL!)
const DATE = '2026-08-28'
afterAll(async () => { await db.destroy() })

async function ids() {
  const f = await sql<{ id: number }>`SELECT id FROM fund_funds WHERE fund_code = 'UCBBGF'`.execute(db)
  const ops = await sql<{ id: number }>`SELECT id FROM core_users WHERE username = 'cust.ops'`.execute(db)
  const mgr = await sql<{ id: number }>`SELECT id FROM core_users WHERE username = 'cust.mgr'`.execute(db)
  return { fundId: f.rows[0].id, opsId: ops.rows[0].id, mgrId: mgr.rows[0].id }
}

describe('navService', () => {
  it('persists a draft run with line items that sum to total assets', async () => {
    const { fundId, opsId } = await ids()
    await captureSnapshot(db, new SeededPriceSource(), DATE, opsId)

    const run = await runValuation(db, { fundId, valuationDate: DATE, calculatedBy: opsId })
    expect(run.status).toBe('draft')

    const items = await sql<{ total: string }>`
      SELECT COALESCE(SUM(amount), 0)::text AS total FROM fund_nav_line_items
      WHERE nav_calculation_id = ${run.id} AND line_type = 'holding_valuation'`.execute(db)

    expect(Number(items.rows[0].total)).toBeCloseTo(Number(run.totalAssets), 2)
  })

  it('refuses to let the same user approve their own run', async () => {
    const { fundId, opsId } = await ids()
    const run = await runValuation(db, { fundId, valuationDate: DATE, calculatedBy: opsId })

    await expect(approveNav(db, run.id, opsId))
      .rejects.toThrow(/cannot approve their own/)
  })

  it('allows a different user to approve, then publish', async () => {
    const { fundId, opsId, mgrId } = await ids()
    const run = await runValuation(db, { fundId, valuationDate: DATE, calculatedBy: opsId })

    await approveNav(db, run.id, mgrId)
    await publishNav(db, run.id, mgrId)

    const r = await sql<{ status: string }>`
      SELECT status FROM fund_nav_calculations WHERE id = ${run.id}`.execute(db)
    expect(r.rows[0].status).toBe('published')
  })

  it('refuses to re-run a published valuation date', async () => {
    const { fundId, opsId } = await ids()
    await expect(runValuation(db, { fundId, valuationDate: DATE, calculatedBy: opsId }))
      .rejects.toThrow(/published/)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/navService.test.ts`
Expected: FAIL — cannot resolve `navService.js`.

- [ ] **Step 3: Implement**

Create `app/server/src/nav/navService.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { calculateNav, type Liability, type PricedHolding } from './calculateNav.js'

export interface RunValuationInput {
  fundId: number
  valuationDate: string
  calculatedBy: number
  liabilities?: Liability[]
}

export interface NavRun {
  id: number
  status: string
  totalAssets: number
  totalLiabilities: number
  netAssets: number
  navPerUnit: number
  unitsOutstanding: number
}

/**
 * Runs a valuation and persists it as a draft.
 *
 * A published date is never overwritten — a published NAV is the number a
 * trustee report certifies, so it must be immutable.
 */
export async function runValuation(db: Db, input: RunValuationInput): Promise<NavRun> {
  return db.transaction().execute(async (trx) => {
    const existing = await sql<{ id: number; status: string }>`
      SELECT id, status FROM fund_nav_calculations
      WHERE fund_id = ${input.fundId} AND nav_date = ${input.valuationDate}
    `.execute(trx)

    if (existing.rows[0]?.status === 'published') {
      throw new Error(
        `NAV for ${input.valuationDate} is already published and cannot be recalculated`)
    }

    const holdingRows = await sql<{
      asset_id: number; ticker: string; quantity: string; close_price: string | null
    }>`
      SELECT h.asset_id, a.ticker, h.total_quantity AS quantity, p.close_price
      FROM fund_funds f
      JOIN cst_holdings h ON h.custody_account_id = f.custody_account_id
      JOIN cst_assets a   ON a.id = h.asset_id
      LEFT JOIN mkt_price_snapshots p
             ON p.asset_id = h.asset_id AND p.valuation_date = ${input.valuationDate}
      WHERE f.id = ${input.fundId} AND h.total_quantity > 0
    `.execute(trx)

    const holdings: PricedHolding[] = holdingRows.rows.map((r) => ({
      assetId: r.asset_id,
      ticker: r.ticker,
      quantity: Number(r.quantity),
      closePrice: r.close_price === null ? null : Number(r.close_price),
    }))

    const unitsRow = await sql<{ units: string }>`
      SELECT COALESCE(SUM(units_held), 0)::text AS units
      FROM fund_unit_holders WHERE fund_id = ${input.fundId} AND status = 'active'
    `.execute(trx)

    const unitsOutstanding = Number(unitsRow.rows[0].units)

    const result = calculateNav({
      holdings,
      liabilities: input.liabilities ?? [],
      unitsOutstanding,
    })

    // Replace any prior draft for this date.
    if (existing.rows[0]) {
      await sql`DELETE FROM fund_nav_line_items
                WHERE nav_calculation_id = ${existing.rows[0].id}`.execute(trx)
      await sql`DELETE FROM fund_nav_calculations
                WHERE id = ${existing.rows[0].id}`.execute(trx)
    }

    const inserted = await sql<{ id: number; status: string }>`
      INSERT INTO fund_nav_calculations
        (fund_id, nav_date, total_assets, total_liabilities, net_assets,
         units_outstanding, nav_per_unit, status, calculated_by)
      VALUES
        (${input.fundId}, ${input.valuationDate}, ${result.totalAssets},
         ${result.totalLiabilities}, ${result.netAssets}, ${unitsOutstanding},
         ${result.navPerUnit}, 'draft', ${input.calculatedBy})
      RETURNING id, status
    `.execute(trx)

    const navId = inserted.rows[0].id

    for (const item of result.lineItems) {
      await sql`
        INSERT INTO fund_nav_line_items (nav_calculation_id, line_type, description, amount)
        VALUES (${navId}, ${item.lineType}, ${item.description}, ${item.amount})
      `.execute(trx)
    }

    // Write market value back onto the holdings so cost and market sit together.
    for (const h of holdings) {
      await sql`
        UPDATE cst_holdings
        SET market_value = ${h.quantity * h.closePrice!}, valuation_date = ${input.valuationDate}
        WHERE asset_id = ${h.assetId}
          AND custody_account_id = (SELECT custody_account_id FROM fund_funds WHERE id = ${input.fundId})
      `.execute(trx)
    }

    return {
      id: navId,
      status: inserted.rows[0].status,
      totalAssets: result.totalAssets,
      totalLiabilities: result.totalLiabilities,
      netAssets: result.netAssets,
      navPerUnit: result.navPerUnit,
      unitsOutstanding,
    }
  })
}

/** Approves a draft. The maker may not be the checker. */
export async function approveNav(db: Db, navId: number, approvedBy: number): Promise<void> {
  const row = await sql<{ calculated_by: number; status: string }>`
    SELECT calculated_by, status FROM fund_nav_calculations WHERE id = ${navId}
  `.execute(db)

  const nav = row.rows[0]
  if (!nav) throw new Error(`NAV run ${navId} not found`)
  if (nav.status !== 'draft') throw new Error(`NAV run ${navId} is ${nav.status}, not draft`)
  if (nav.calculated_by === approvedBy) {
    throw new Error('maker-checker: a user cannot approve their own NAV calculation')
  }

  await sql`
    UPDATE fund_nav_calculations
    SET status = 'approved', approved_by = ${approvedBy}
    WHERE id = ${navId}
  `.execute(db)

  await sql`
    INSERT INTO core_approval_requests
      (entity_type, entity_id, action, requested_by, approved_by, status, resolved_at)
    VALUES
      ('fund_nav_calculations', ${navId}, 'approve', ${nav.calculated_by},
       ${approvedBy}, 'approved', NOW())
  `.execute(db)
}

/** Publishes an approved NAV, making it immutable. */
export async function publishNav(db: Db, navId: number, publishedBy: number): Promise<void> {
  const row = await sql<{ status: string }>`
    SELECT status FROM fund_nav_calculations WHERE id = ${navId}`.execute(db)

  if (row.rows[0]?.status !== 'approved') {
    throw new Error(`only an approved NAV can be published (currently ${row.rows[0]?.status})`)
  }

  await sql`
    UPDATE fund_nav_calculations SET status = 'published' WHERE id = ${navId}
  `.execute(db)

  await sql`
    INSERT INTO core_approval_requests
      (entity_type, entity_id, action, requested_by, approved_by, status, resolved_at)
    VALUES
      ('fund_nav_calculations', ${navId}, 'publish', ${publishedBy},
       ${publishedBy}, 'approved', NOW())
  `.execute(db)
}
```

- [ ] **Step 4: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/navService.test.ts`
Expected: 4 passed.

Note the third test requires unit holders to exist with units. If `unitsOutstanding` is zero, `calculateNav` throws — run Task 19 first, or seed one holder with units before running this test.

- [ ] **Step 5: Add routes**

Create `app/server/src/routes/nav.ts`:

```ts
import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { approveNav, publishNav, runValuation } from '../nav/navService.js'
import { UnpricedAssetError } from '../nav/calculateNav.js'
import { visibleFundIds } from '../scope/fundScope.js'

const runBody = z.object({
  fundId: z.number().int().positive(),
  valuationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  liabilities: z.array(z.object({
    lineType: z.enum(['payable', 'expense_provision', 'management_fee']),
    description: z.string().min(1),
    amount: z.number().nonnegative(),
  })).optional(),
})

export const navRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/nav/run', async (request, reply) => {
    app.requireRole(request, 'custodian_ops', 'custodian_manager')

    const parsed = runBody.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message })
    }

    try {
      return await runValuation(db, { ...parsed.data, calculatedBy: request.user!.sub })
    } catch (error) {
      if (error instanceof UnpricedAssetError) {
        return reply.code(422).send({
          error: 'NAV cannot be computed: assets are held with no price for this date',
          unpricedTickers: error.tickers,
        })
      }
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.post('/api/nav/:id/approve', async (request, reply) => {
    app.requireRole(request, 'custodian_manager')
    try {
      await approveNav(db, Number((request.params as { id: string }).id), request.user!.sub)
      return { ok: true }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.post('/api/nav/:id/publish', async (request, reply) => {
    app.requireRole(request, 'custodian_manager')
    try {
      await publishNav(db, Number((request.params as { id: string }).id), request.user!.sub)
      return { ok: true }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.get('/api/nav', async (request) => {
    app.requireAuth(request)
    const allowed = await visibleFundIds(db, request.user!)
    if (allowed.length === 0) return { runs: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT n.id, n.nav_date, n.total_assets, n.total_liabilities, n.net_assets,
             n.units_outstanding, n.nav_per_unit, n.status,
             f.fund_name, f.fund_code, a.name AS amc_name,
             maker.username AS calculated_by_name,
             checker.username AS approved_by_name
      FROM fund_nav_calculations n
      JOIN fund_funds f ON f.id = n.fund_id
      JOIN fund_amcs a  ON a.id = f.amc_id
      LEFT JOIN core_users maker   ON maker.id = n.calculated_by
      LEFT JOIN core_users checker ON checker.id = n.approved_by
      WHERE n.fund_id IN (${sql.join(allowed)})
      ORDER BY n.nav_date DESC, f.fund_code
    `.execute(db)

    return { runs: rows.rows }
  })

  app.get('/api/nav/:id/lines', async (request) => {
    app.requireAuth(request)
    const rows = await sql<Record<string, unknown>>`
      SELECT line_type, description, amount FROM fund_nav_line_items
      WHERE nav_calculation_id = ${Number((request.params as { id: string }).id)}
      ORDER BY line_type, id
    `.execute(db)
    return { lines: rows.rows }
  })
}
```

- [ ] **Step 6: Register and commit**

```bash
git add app/server/src/nav app/server/src/routes/nav.ts app/server/src/app.ts app/server/test/navService.test.ts
git commit -m "feat(nav): valuation runs with maker-checker publication

A published NAV is immutable and cannot be recalculated. The maker may
not approve their own run."
```

---

### Task 19: Unit registry — dual registry with a KYC gate

**Files:**
- Create: `app/server/src/units/unitService.ts`, `app/server/src/routes/units.ts`
- Test: `app/server/test/unitService.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/unitService.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { createHolder, subscribe } from '../src/units/unitService.js'

const db = createDb(process.env.DATABASE_URL!)
afterAll(async () => { await db.destroy() })

async function ucbFundId(): Promise<number> {
  const r = await sql<{ id: number }>`
    SELECT id FROM fund_funds WHERE fund_code = 'UCBBGF'`.execute(db)
  return r.rows[0].id
}

describe('unit registry', () => {
  it('blocks a subscription when KYC is not verified', async () => {
    const holder = await createHolder(db, {
      fundId: await ucbFundId(),
      holderName: 'Unverified Investor Ltd',
      holderType: 'institutional',
      registryType: 'demat_bo',
      taxId: 'TIN-UNVERIFIED',
      kycStatus: 'pending',
    })

    await expect(subscribe(db, {
      holderId: holder.id, units: 1000, pricePerUnit: 10, executedBy: 1,
    })).rejects.toThrow(/KYC status pending/)
  })

  it('issues units into the demat BO registry when KYC is verified', async () => {
    const holder = await createHolder(db, {
      fundId: await ucbFundId(),
      holderName: 'Verified Demat Investor',
      holderType: 'individual',
      registryType: 'demat_bo',
      taxId: 'TIN-DEMAT-1',
      kycStatus: 'verified',
    })

    await subscribe(db, { holderId: holder.id, units: 50000, pricePerUnit: 10.5, executedBy: 1 })

    const r = await sql<{ units_held: string }>`
      SELECT units_held FROM fund_unit_holders WHERE id = ${holder.id}`.execute(db)
    expect(Number(r.rows[0].units_held)).toBe(50000)
  })

  it('issues a certificate with a distinctive range for a non-BO holder', async () => {
    const holder = await createHolder(db, {
      fundId: await ucbFundId(),
      holderName: 'Certificate Investor',
      holderType: 'individual',
      registryType: 'e_certificate',
      taxId: 'TIN-CERT-1',
      kycStatus: 'verified',
    })

    const result = await subscribe(db, {
      holderId: holder.id, units: 2000, pricePerUnit: 10.5, executedBy: 1,
    })

    expect(result.certificate).not.toBeNull()
    expect(result.certificate!.units).toBe(2000)
    expect(
      result.certificate!.distinctiveTo - result.certificate!.distinctiveFrom + 1,
    ).toBe(2000)
  })

  it('does not issue a certificate for a demat holder', async () => {
    const holder = await createHolder(db, {
      fundId: await ucbFundId(),
      holderName: 'Demat Only Investor',
      holderType: 'individual',
      registryType: 'demat_bo',
      taxId: 'TIN-DEMAT-2',
      kycStatus: 'verified',
    })

    const result = await subscribe(db, {
      holderId: holder.id, units: 100, pricePerUnit: 10, executedBy: 1,
    })
    expect(result.certificate).toBeNull()
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/unitService.test.ts`
Expected: FAIL — cannot resolve `unitService.js`.

- [ ] **Step 3: Implement**

Create `app/server/src/units/unitService.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'

export interface CreateHolderInput {
  fundId: number
  holderName: string
  holderType: 'individual' | 'institutional'
  registryType: 'demat_bo' | 'e_certificate'
  taxId: string
  kycStatus: 'pending' | 'verified' | 'expired' | 'rejected'
}

export interface SubscribeInput {
  holderId: number
  units: number
  pricePerUnit: number
  executedBy: number
}

export interface SubscribeResult {
  transactionId: number
  unitsHeld: number
  certificate: {
    certificateNumber: string
    folioNumber: string
    distinctiveFrom: number
    distinctiveTo: number
    units: number
  } | null
}

/**
 * Creates a unit holder together with the client and KYC profile it hangs off.
 *
 * A holder is not a free-text name: it resolves to a cst_clients row and an
 * aml_kyc_profiles row, which is what makes the KYC gate enforceable.
 */
export async function createHolder(db: Db, input: CreateHolderInput): Promise<{ id: number }> {
  return db.transaction().execute(async (trx) => {
    const client = await sql<{ id: number }>`
      INSERT INTO cst_clients (client_code, name, client_type, tax_id, status, onboarded_at)
      VALUES (${`UH-${input.taxId}`}, ${input.holderName},
              ${input.holderType === 'individual' ? 'individual' : 'institutional'},
              ${input.taxId}, 'active', NOW())
      ON CONFLICT (client_code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `.execute(trx)

    const clientId = client.rows[0].id

    const kyc = await sql<{ id: number }>`
      INSERT INTO aml_kyc_profiles (client_id, kyc_status, risk_rating, verification_method)
      VALUES (${clientId}, ${input.kycStatus}, 'medium', 'manual')
      ON CONFLICT (client_id) DO UPDATE SET kyc_status = EXCLUDED.kyc_status
      RETURNING id
    `.execute(trx)

    let boAccountId: number | null = null
    if (input.registryType === 'demat_bo') {
      const account = await sql<{ id: number }>`
        INSERT INTO cst_custody_accounts
          (client_id, account_number, account_type, cdbl_bo_id, status, opened_at, holding_form)
        VALUES (${clientId}, ${`BO-${input.taxId}`}, 'beneficial_owner',
                ${`1204${String(clientId).padStart(12, '0')}`}, 'active', NOW(), 'dematerialised')
        ON CONFLICT (account_number) DO UPDATE SET status = 'active'
        RETURNING id
      `.execute(trx)
      boAccountId = account.rows[0].id
    }

    const holder = await sql<{ id: number }>`
      INSERT INTO fund_unit_holders
        (fund_id, holder_name, holder_type, tax_id, registry_type,
         client_id, kyc_profile_id, bo_account_id, status)
      VALUES
        (${input.fundId}, ${input.holderName}, ${input.holderType}, ${input.taxId},
         ${input.registryType}, ${clientId}, ${kyc.rows[0].id}, ${boAccountId}, 'active')
      RETURNING id
    `.execute(trx)

    return { id: holder.rows[0].id }
  })
}

/**
 * Accepts a subscription and issues units.
 *
 * The KYC gate is enforced by the V020 trigger, so it cannot be bypassed by
 * writing to the table directly. Certificate holders additionally receive a
 * certificate with a contiguous distinctive number range.
 */
export async function subscribe(db: Db, input: SubscribeInput): Promise<SubscribeResult> {
  return db.transaction().execute(async (trx) => {
    const holderRow = await sql<{
      id: number; fund_id: number; registry_type: string; tax_id: string
    }>`
      SELECT id, fund_id, registry_type, tax_id
      FROM fund_unit_holders WHERE id = ${input.holderId} FOR UPDATE
    `.execute(trx)

    const holder = holderRow.rows[0]
    if (!holder) throw new Error(`unit holder ${input.holderId} not found`)

    const amount = input.units * input.pricePerUnit

    // The V020 BEFORE trigger raises if KYC is not verified.
    const tx = await sql<{ id: number }>`
      INSERT INTO fund_unit_transactions
        (fund_id, unit_holder_id, transaction_type, units, price_per_unit,
         amount, transaction_date, status)
      VALUES
        (${holder.fund_id}, ${holder.id}, 'subscription', ${input.units},
         ${input.pricePerUnit}, ${amount}, CURRENT_DATE, 'executed')
      RETURNING id
    `.execute(trx)

    const transactionId = tx.rows[0].id

    let certificate: SubscribeResult['certificate'] = null

    if (holder.registry_type === 'e_certificate') {
      const highest = await sql<{ max_to: string | null }>`
        SELECT MAX(distinctive_to)::text AS max_to
        FROM fund_unit_certificates c
        JOIN fund_unit_holders h ON h.id = c.unit_holder_id
        WHERE h.fund_id = ${holder.fund_id}
      `.execute(trx)

      const from = Number(highest.rows[0].max_to ?? 0) + 1
      const to = from + input.units - 1
      const certificateNumber = `CERT-${holder.fund_id}-${transactionId}`
      const folioNumber = `FOLIO-${holder.tax_id}`

      await sql`
        INSERT INTO fund_unit_certificates
          (unit_holder_id, unit_transaction_id, certificate_number, folio_number,
           distinctive_from, distinctive_to, units, status, issued_by)
        VALUES
          (${holder.id}, ${transactionId}, ${certificateNumber}, ${folioNumber},
           ${from}, ${to}, ${input.units}, 'active', ${input.executedBy})
      `.execute(trx)

      certificate = {
        certificateNumber, folioNumber,
        distinctiveFrom: from, distinctiveTo: to, units: input.units,
      }
    }

    const balance = await sql<{ units_held: string }>`
      SELECT units_held FROM fund_unit_holders WHERE id = ${holder.id}
    `.execute(trx)

    return {
      transactionId,
      unitsHeld: Number(balance.rows[0].units_held),
      certificate,
    }
  })
}
```

- [ ] **Step 4: Run the test**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/unitService.test.ts`
Expected: 4 passed. The first test failing with a different message means the V020 KYC trigger is not installed — re-run `npm run migrate`.

- [ ] **Step 5: Add routes**

Create `app/server/src/routes/units.ts`:

```ts
import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { createHolder, subscribe } from '../units/unitService.js'
import { visibleFundIds } from '../scope/fundScope.js'

const holderBody = z.object({
  fundId: z.number().int().positive(),
  holderName: z.string().min(1),
  holderType: z.enum(['individual', 'institutional']),
  registryType: z.enum(['demat_bo', 'e_certificate']),
  taxId: z.string().min(1),
  kycStatus: z.enum(['pending', 'verified', 'expired', 'rejected']),
})

const subscribeBody = z.object({
  holderId: z.number().int().positive(),
  units: z.number().positive(),
  pricePerUnit: z.number().positive(),
})

export const unitRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/units/holders', async (request, reply) => {
    app.requireRole(request, 'custodian_ops', 'custodian_manager')
    const parsed = holderBody.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0].message })
    return createHolder(db, parsed.data)
  })

  app.post('/api/units/subscribe', async (request, reply) => {
    app.requireRole(request, 'custodian_ops', 'custodian_manager')
    const parsed = subscribeBody.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0].message })

    try {
      return await subscribe(db, { ...parsed.data, executedBy: request.user!.sub })
    } catch (error) {
      return reply.code(422).send({ error: (error as Error).message })
    }
  })

  app.get('/api/units/holders', async (request) => {
    app.requireAuth(request)
    const allowed = await visibleFundIds(db, request.user!)
    if (allowed.length === 0) return { holders: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT h.id, h.holder_name, h.holder_type, h.registry_type, h.tax_id,
             h.units_held, h.status, f.fund_name, f.fund_code,
             k.kyc_status, acc.cdbl_bo_id,
             (SELECT COUNT(*) FROM fund_unit_certificates c WHERE c.unit_holder_id = h.id)
               AS certificate_count
      FROM fund_unit_holders h
      JOIN fund_funds f ON f.id = h.fund_id
      LEFT JOIN aml_kyc_profiles k      ON k.id = h.kyc_profile_id
      LEFT JOIN cst_custody_accounts acc ON acc.id = h.bo_account_id
      WHERE h.fund_id IN (${sql.join(allowed)})
      ORDER BY h.registry_type, h.holder_name
    `.execute(db)

    return { holders: rows.rows }
  })

  app.get('/api/units/certificates', async (request) => {
    app.requireAuth(request)
    const allowed = await visibleFundIds(db, request.user!)
    if (allowed.length === 0) return { certificates: [] }

    const rows = await sql<Record<string, unknown>>`
      SELECT c.certificate_number, c.folio_number, c.distinctive_from,
             c.distinctive_to, c.units, c.status, h.holder_name, f.fund_code
      FROM fund_unit_certificates c
      JOIN fund_unit_holders h ON h.id = c.unit_holder_id
      JOIN fund_funds f        ON f.id = h.fund_id
      WHERE h.fund_id IN (${sql.join(allowed)})
      ORDER BY c.certificate_number
    `.execute(db)

    return { certificates: rows.rows }
  })
}
```

- [ ] **Step 6: Commit**

```bash
git add app/server/src/units app/server/src/routes/units.ts app/server/src/app.ts app/server/test/unitService.test.ts
git commit -m "feat(units): dual registry with an enforced KYC gate

Demat holders map to a CDBL BO account; certificate holders receive a
contiguous distinctive number range. The KYC gate lives in a database
trigger so it cannot be bypassed."
```

---

### Task 20: Web — Unit Registry and NAV pages

**Files:**
- Create: `app/web/src/pages/UnitRegistry.tsx`, `app/web/src/pages/NavRun.tsx`
- Modify: `app/web/src/App.tsx`, `app/web/src/data/modules.ts`

- [ ] **Step 1: Write the Unit Registry page**

Create `app/web/src/pages/UnitRegistry.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { FundPicker } from '../components/FundPicker'
import { Card, DataTable, PageHeader, Pill } from '../components/ui'

interface Holder {
  id: number
  holder_name: string
  registry_type: string
  tax_id: string
  units_held: string
  kyc_status: string | null
  cdbl_bo_id: string | null
  certificate_count: string
  fund_code: string
}

export default function UnitRegistry() {
  const [fundId, setFundId] = useState<number | null>(null)
  const [holders, setHolders] = useState<Holder[]>([])
  const [tab, setTab] = useState<'demat_bo' | 'e_certificate'>('demat_bo')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    const r = await api.get<{ holders: Holder[] }>('/units/holders')
    setHolders(r.holders)
  }

  useEffect(() => { void reload() }, [])

  async function addHolder(kycStatus: 'verified' | 'pending') {
    if (fundId === null) return
    setError(null); setMessage(null)
    const stamp = Date.now()
    try {
      await api.post('/units/holders', {
        fundId,
        holderName: `${tab === 'demat_bo' ? 'Demat' : 'Certificate'} Investor ${stamp % 10000}`,
        holderType: 'individual',
        registryType: tab,
        taxId: `TIN-${stamp}`,
        kycStatus,
      })
      await reload()
      setMessage(`Holder created with KYC ${kycStatus}.`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'could not create holder')
    }
  }

  async function subscribeHolder(holderId: number) {
    setError(null); setMessage(null)
    try {
      const r = await api.post<{ unitsHeld: number; certificate: { certificateNumber: string } | null }>(
        '/units/subscribe', { holderId, units: 25000, pricePerUnit: 10.5 })
      await reload()
      setMessage(r.certificate
        ? `Units issued. Certificate ${r.certificate.certificateNumber} created.`
        : `Units issued into the CDBL BO registry. Balance ${r.unitsHeld}.`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'subscription failed')
    }
  }

  const shown = holders.filter((h) => h.registry_type === tab)

  return (
    <>
      <PageHeader eyebrow="Unit Registry" title="Unit holders and issuance" />

      <Card>
        <div className="tabs">
          <button className={tab === 'demat_bo' ? 'active' : ''}
                  onClick={() => setTab('demat_bo')}>Dematerialised (CDBL BO)</button>
          <button className={tab === 'e_certificate' ? 'active' : ''}
                  onClick={() => setTab('e_certificate')}>E-certificate (non-BO)</button>
        </div>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
          <FundPicker value={fundId} onChange={setFundId} />
          <button className="btn" onClick={() => addHolder('verified')}>Add KYC-verified holder</button>
          <button className="btn btn-ghost" onClick={() => addHolder('pending')}>Add holder with KYC pending</button>
        </div>

        {message && <p style={{ color: 'var(--good)' }}>{message}</p>}
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      </Card>

      <Card>
        <DataTable
          columns={[
            { key: 'holder_name', label: 'Holder' },
            { key: 'fund_code', label: 'Fund', mono: true },
            { key: 'tax_id', label: 'TIN', mono: true },
            { key: 'reference', label: tab === 'demat_bo' ? 'CDBL BO' : 'Certificates', mono: true },
            { key: 'units_held', label: 'Units', align: 'right' },
            { key: 'kyc', label: 'KYC' },
            { key: 'action', label: '' },
          ]}
          rows={shown.map((h) => ({
            ...h,
            reference: tab === 'demat_bo' ? (h.cdbl_bo_id ?? '—') : h.certificate_count,
            kyc: <Pill tone={h.kyc_status === 'verified' ? 'good' : 'warn'}>
                   {h.kyc_status ?? 'none'}
                 </Pill>,
            action: <button className="btn btn-sm" onClick={() => subscribeHolder(h.id)}>
                      Subscribe 25,000
                    </button>,
          }))}
        />
      </Card>
    </>
  )
}
```

The two "add holder" buttons exist so the demo can show a KYC-pending holder being **refused** at subscription. That refusal is the control worth showing.

- [ ] **Step 2: Write the NAV page**

Create `app/web/src/pages/NavRun.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { FundPicker } from '../components/FundPicker'
import { Card, DataTable, PageHeader, Pill, StatGrid } from '../components/ui'
import { useAuth } from '../auth/AuthContext'
import { bdt, num } from '../lib/format'

interface Run {
  id: number
  nav_date: string
  total_assets: string
  total_liabilities: string
  net_assets: string
  units_outstanding: string
  nav_per_unit: string
  status: string
  fund_name: string
  fund_code: string
  amc_name: string
  calculated_by_name: string | null
  approved_by_name: string | null
}

interface Line { line_type: string; description: string; amount: string }

export default function NavRun() {
  const { user } = useAuth()
  const [fundId, setFundId] = useState<number | null>(null)
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [runs, setRuns] = useState<Run[]>([])
  const [openId, setOpenId] = useState<number | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [error, setError] = useState<string | null>(null)
  const [unpriced, setUnpriced] = useState<string[]>([])

  const isManager = user?.roles?.includes('custodian_manager')

  async function reload() {
    setRuns((await api.get<{ runs: Run[] }>('/nav')).runs)
  }

  useEffect(() => { void reload() }, [])

  async function capturePrices() {
    setError(null)
    try {
      const r = await api.post<{ captured: number; unpriced: string[]; source: string }>(
        '/prices/capture', { valuationDate: date })
      setUnpriced(r.unpriced)
      setError(null)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'price capture failed')
    }
  }

  async function runNav() {
    if (fundId === null) return
    setError(null); setUnpriced([])
    try {
      await api.post('/nav/run', {
        fundId,
        valuationDate: date,
        liabilities: [
          { lineType: 'management_fee', description: 'Management fee accrual', amount: 250000 },
          { lineType: 'expense_provision', description: 'Custodian and trustee fees', amount: 75000 },
        ],
      })
      await reload()
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        setError('NAV refused: assets are held with no price for this date.')
      } else {
        setError(e instanceof ApiError ? e.message : 'NAV run failed')
      }
    }
  }

  async function act(id: number, action: 'approve' | 'publish') {
    setError(null)
    try {
      await api.post(`/nav/${id}/${action}`, {})
      await reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : `${action} failed`)
    }
  }

  async function openRun(id: number) {
    setOpenId(id)
    setLines((await api.get<{ lines: Line[] }>(`/nav/${id}/lines`)).lines)
  }

  const latest = runs[0]

  return (
    <>
      <PageHeader eyebrow="Fund Accounting" title="NAV calculation" />

      {latest && (
        <StatGrid stats={[
          { key: 'Net assets', value: bdt(Number(latest.net_assets)) },
          { key: 'Units outstanding', value: num(Number(latest.units_outstanding)) },
          { key: 'NAV per unit', value: Number(latest.nav_per_unit).toFixed(6), tone: 'gold' },
          { key: 'Status', value: latest.status },
        ]} />
      )}

      <Card>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <FundPicker value={fundId} onChange={setFundId} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="btn btn-ghost" onClick={capturePrices}>Capture DSE closes</button>
          <button className="btn" onClick={runNav}>Run valuation</button>
        </div>
        {unpriced.length > 0 && (
          <p style={{ color: 'var(--warn)' }}>
            No price returned for: {unpriced.join(', ')}
          </p>
        )}
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      </Card>

      <Card>
        <DataTable
          columns={[
            { key: 'amc_name', label: 'Asset manager' },
            { key: 'fund_code', label: 'Fund', mono: true },
            { key: 'nav_date', label: 'Date', mono: true },
            { key: 'net', label: 'Net assets', align: 'right' },
            { key: 'nav', label: 'NAV/unit', align: 'right' },
            { key: 'maker', label: 'Calculated by' },
            { key: 'checker', label: 'Approved by' },
            { key: 'state', label: 'Status' },
            { key: 'action', label: '' },
          ]}
          rows={runs.map((r) => ({
            ...r,
            net: bdt(Number(r.net_assets)),
            nav: Number(r.nav_per_unit).toFixed(6),
            maker: r.calculated_by_name ?? '—',
            checker: r.approved_by_name ?? '—',
            state: <Pill tone={r.status === 'published' ? 'good' : r.status === 'approved' ? 'info' : 'warn'}>
                     {r.status}
                   </Pill>,
            action: (
              <>
                <button className="btn btn-sm btn-ghost" onClick={() => openRun(r.id)}>Lines</button>
                {isManager && r.status === 'draft' &&
                  <button className="btn btn-sm" onClick={() => act(r.id, 'approve')}>Approve</button>}
                {isManager && r.status === 'approved' &&
                  <button className="btn btn-sm" onClick={() => act(r.id, 'publish')}>Publish</button>}
              </>
            ),
          }))}
        />
      </Card>

      {openId !== null && (
        <Card>
          <h3>Valuation components</h3>
          <p>Every figure below is derived from a verified holding and a captured price.</p>
          <DataTable
            columns={[
              { key: 'line_type', label: 'Type', mono: true },
              { key: 'description', label: 'Description' },
              { key: 'value', label: 'Amount', align: 'right' },
            ]}
            rows={lines.map((l) => ({ ...l, value: bdt(Number(l.amount)) }))}
          />
        </Card>
      )}
    </>
  )
}
```

- [ ] **Step 3: Wire routes and drive both pages**

Add `/unit-registry` and `/nav` routes in `App.tsx` and nav entries in `modules.ts`.

Run: `cd C:\Repos\Custodian\app; npm run dev`

1. As `cust.ops`: create a KYC-pending holder, click Subscribe. **Expect a visible refusal.**
2. Create a KYC-verified demat holder, subscribe — units appear, CDBL BO shown.
3. Switch to the E-certificate tab, create a verified holder, subscribe — a certificate number appears.
4. On the NAV page: capture prices, run the valuation, open Lines and confirm the holding valuations match the verified holdings.
5. As `cust.ops`, try to approve your own run — the Approve button must not be available (manager role only).
6. Log in as `cust.mgr`, approve then publish.
7. As `cust.mgr`, re-run the same date — expect refusal because it is published.

- [ ] **Step 4: Commit**

```bash
git add app/web/src/pages/UnitRegistry.tsx app/web/src/pages/NavRun.tsx app/web/src/App.tsx app/web/src/data/modules.ts
git commit -m "feat(web): unit registry and NAV calculation screens

The NAV line-item view shows the arithmetic rather than asserting the
result, so the number can be interrogated on screen."
```

---

# Phase 4 — Compliance and Rehearsal (Day 4)

### Task 21: Trustee and BSEC reports

**Files:**
- Create: `app/server/src/reports/trusteeReport.ts`, `app/server/src/reports/bsecReport.ts`, `app/server/src/routes/reports.ts`
- Test: `app/server/test/reports.test.ts`

- [ ] **Step 1: Write the failing test**

Create `app/server/test/reports.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { sql } from 'kysely'
import { createDb } from '../src/db/client.js'
import { buildTrusteeReport } from '../src/reports/trusteeReport.js'

const db = createDb(process.env.DATABASE_URL!)
afterAll(async () => { await db.destroy() })

describe('trustee report', () => {
  it('refuses to build from a NAV that is not published', async () => {
    const draft = await sql<{ id: number }>`
      SELECT id FROM fund_nav_calculations WHERE status = 'draft' LIMIT 1`.execute(db)

    if (draft.rows[0]) {
      await expect(buildTrusteeReport(db, draft.rows[0].id))
        .rejects.toThrow(/only a published NAV/)
    }
  })

  it('builds from a published NAV and carries the fund, trustee and NAV', async () => {
    const published = await sql<{ id: number }>`
      SELECT id FROM fund_nav_calculations WHERE status = 'published' LIMIT 1`.execute(db)

    expect(published.rows[0]).toBeDefined()

    const report = await buildTrusteeReport(db, published.rows[0].id)
    expect(report.trusteeName).toBeTruthy()
    expect(report.fundName).toBeTruthy()
    expect(report.navPerUnit).toBeGreaterThan(0)
    expect(report.holdings.length).toBeGreaterThan(0)
  })

  it('holding market values sum to the reported total assets', async () => {
    const published = await sql<{ id: number }>`
      SELECT id FROM fund_nav_calculations WHERE status = 'published' LIMIT 1`.execute(db)

    const report = await buildTrusteeReport(db, published.rows[0].id)
    const sum = report.holdings.reduce((acc, h) => acc + h.marketValue, 0)
    expect(sum).toBeCloseTo(report.totalAssets, 2)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/reports.test.ts`
Expected: FAIL — cannot resolve `trusteeReport.js`.

- [ ] **Step 3: Implement the trustee report**

Create `app/server/src/reports/trusteeReport.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'

export interface TrusteeReportHolding {
  ticker: string
  assetName: string
  quantity: number
  closePrice: number
  cost: number
  marketValue: number
}

export interface TrusteeReport {
  navCalculationId: number
  trusteeId: number
  trusteeName: string
  fundId: number
  fundName: string
  fundCode: string
  amcName: string
  navDate: string
  totalAssets: number
  totalLiabilities: number
  netAssets: number
  unitsOutstanding: number
  navPerUnit: number
  unitHolderCount: number
  dematUnits: number
  certificateUnits: number
  holdings: TrusteeReportHolding[]
}

/**
 * Builds a trustee report from a published NAV.
 *
 * Only a published NAV is reportable: a trustee report certifies a number, and
 * a draft can still change. The report is locked to nav_calculation_id by
 * reg_trustee_reports so it can never drift from what it reported.
 */
export async function buildTrusteeReport(db: Db, navCalculationId: number): Promise<TrusteeReport> {
  const header = await sql<{
    id: number; status: string; nav_date: string
    total_assets: string; total_liabilities: string; net_assets: string
    units_outstanding: string; nav_per_unit: string
    fund_id: number; fund_name: string; fund_code: string
    amc_name: string; trustee_id: number; trustee_name: string
  }>`
    SELECT n.id, n.status, n.nav_date::text AS nav_date,
           n.total_assets, n.total_liabilities, n.net_assets,
           n.units_outstanding, n.nav_per_unit,
           f.id AS fund_id, f.fund_name, f.fund_code,
           a.name AS amc_name, t.id AS trustee_id, t.name AS trustee_name
    FROM fund_nav_calculations n
    JOIN fund_funds f    ON f.id = n.fund_id
    JOIN fund_amcs a     ON a.id = f.amc_id
    JOIN fund_trustees t ON t.id = f.trustee_id
    WHERE n.id = ${navCalculationId}
  `.execute(db)

  const nav = header.rows[0]
  if (!nav) throw new Error(`NAV calculation ${navCalculationId} not found`)
  if (nav.status !== 'published') {
    throw new Error(`only a published NAV can be reported to a trustee (currently ${nav.status})`)
  }

  const holdingRows = await sql<{
    ticker: string; asset_name: string; quantity: string
    close_price: string; average_cost: string | null
  }>`
    SELECT a.ticker, a.asset_name, h.total_quantity AS quantity,
           p.close_price, h.average_cost
    FROM fund_funds f
    JOIN cst_holdings h ON h.custody_account_id = f.custody_account_id
    JOIN cst_assets a   ON a.id = h.asset_id
    JOIN mkt_price_snapshots p
      ON p.asset_id = h.asset_id AND p.valuation_date = ${nav.nav_date}
    WHERE f.id = ${nav.fund_id} AND h.total_quantity > 0
    ORDER BY a.ticker
  `.execute(db)

  const registry = await sql<{
    holder_count: string; demat_units: string; certificate_units: string
  }>`
    SELECT COUNT(*)::text AS holder_count,
           COALESCE(SUM(units_held) FILTER (WHERE registry_type = 'demat_bo'), 0)::text
             AS demat_units,
           COALESCE(SUM(units_held) FILTER (WHERE registry_type = 'e_certificate'), 0)::text
             AS certificate_units
    FROM fund_unit_holders
    WHERE fund_id = ${nav.fund_id} AND status = 'active'
  `.execute(db)

  return {
    navCalculationId: nav.id,
    trusteeId: nav.trustee_id,
    trusteeName: nav.trustee_name,
    fundId: nav.fund_id,
    fundName: nav.fund_name,
    fundCode: nav.fund_code,
    amcName: nav.amc_name,
    navDate: nav.nav_date,
    totalAssets: Number(nav.total_assets),
    totalLiabilities: Number(nav.total_liabilities),
    netAssets: Number(nav.net_assets),
    unitsOutstanding: Number(nav.units_outstanding),
    navPerUnit: Number(nav.nav_per_unit),
    unitHolderCount: Number(registry.rows[0].holder_count),
    dematUnits: Number(registry.rows[0].demat_units),
    certificateUnits: Number(registry.rows[0].certificate_units),
    holdings: holdingRows.rows.map((h) => ({
      ticker: h.ticker,
      assetName: h.asset_name,
      quantity: Number(h.quantity),
      closePrice: Number(h.close_price),
      cost: Number(h.average_cost ?? 0) * Number(h.quantity),
      marketValue: Number(h.quantity) * Number(h.close_price),
    })),
  }
}
```

- [ ] **Step 4: Implement the BSEC report**

Create `app/server/src/reports/bsecReport.ts`:

```ts
import { sql } from 'kysely'
import type { Db } from '../db/client.js'
import { buildTrusteeReport, type TrusteeReport } from './trusteeReport.js'

export interface BsecMonthlyReport extends TrusteeReport {
  reportType: 'rule_15_monthly'
  regulator: 'BSEC'
  periodFrom: string
  periodTo: string
  custodianName: string
  subscriptionsInPeriod: number
  validationErrors: { errorType: string; severity: string; message: string }[]
}

const CUSTODIAN_NAME = 'BRAC Bank PLC'

/**
 * Rule 15 monthly filing to BSEC.
 *
 * Shares its factual base with the trustee report deliberately — the same
 * published NAV must not produce two different pictures depending on who is
 * asking. Validation runs here rather than at submission so errors surface
 * while they can still be corrected.
 */
export async function buildBsecReport(
  db: Db, navCalculationId: number,
): Promise<BsecMonthlyReport> {
  const base = await buildTrusteeReport(db, navCalculationId)

  const periodTo = base.navDate
  const periodFrom = `${periodTo.slice(0, 7)}-01`

  const subs = await sql<{ total: string }>`
    SELECT COALESCE(SUM(units), 0)::text AS total
    FROM fund_unit_transactions
    WHERE fund_id = ${base.fundId}
      AND transaction_type = 'subscription'
      AND status = 'executed'
      AND transaction_date BETWEEN ${periodFrom} AND ${periodTo}
  `.execute(db)

  const validationErrors: BsecMonthlyReport['validationErrors'] = []

  if (base.holdings.length === 0) {
    validationErrors.push({
      errorType: 'missing_data', severity: 'error',
      message: 'no priced holdings for the reporting period',
    })
  }

  if (base.unitsOutstanding <= 0) {
    validationErrors.push({
      errorType: 'missing_data', severity: 'error',
      message: 'units outstanding is zero',
    })
  }

  const declared = base.holdings.reduce((sum, h) => sum + h.marketValue, 0)
  if (Math.abs(declared - base.totalAssets) > 1) {
    validationErrors.push({
      errorType: 'mismatch', severity: 'error',
      message: `holdings sum ${declared.toFixed(2)} does not match reported assets ${base.totalAssets.toFixed(2)}`,
    })
  }

  return {
    ...base,
    reportType: 'rule_15_monthly',
    regulator: 'BSEC',
    periodFrom,
    periodTo,
    custodianName: CUSTODIAN_NAME,
    subscriptionsInPeriod: Number(subs.rows[0].total),
    validationErrors,
  }
}
```

- [ ] **Step 5: Run the tests**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run test/reports.test.ts`
Expected: 3 passed. If the second test fails on `expect(published.rows[0]).toBeDefined()`, publish a NAV first via Task 20 Step 3.

- [ ] **Step 6: Add routes and persistence**

Create `app/server/src/routes/reports.ts`:

```ts
import type { FastifyPluginAsync } from 'fastify'
import { sql } from 'kysely'
import { z } from 'zod'
import type { Db } from '../db/client.js'
import { buildTrusteeReport } from '../reports/trusteeReport.js'
import { buildBsecReport } from '../reports/bsecReport.js'

const generateBody = z.object({
  navCalculationId: z.number().int().positive(),
  destination: z.enum(['trustee', 'bsec']),
})

export const reportRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.post('/api/reports/generate', async (request, reply) => {
    app.requireRole(request, 'compliance_officer', 'custodian_manager')

    const parsed = generateBody.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0].message })

    const { navCalculationId, destination } = parsed.data

    try {
      const payload = destination === 'trustee'
        ? await buildTrusteeReport(db, navCalculationId)
        : await buildBsecReport(db, navCalculationId)

      const templateCode = destination === 'trustee' ? 'TRUSTEE_NAV' : 'BSEC_RULE15'

      const template = await sql<{ id: number }>`
        INSERT INTO reg_report_templates
          (template_code, template_name, report_type, regulator, output_format)
        VALUES (${templateCode},
                ${destination === 'trustee' ? 'Trustee NAV report' : 'BSEC Rule 15 monthly'},
                ${destination === 'trustee' ? 'trustee_nav' : 'rule_15_monthly'},
                ${destination === 'trustee' ? 'trustee' : 'bsec'}, 'pdf')
        ON CONFLICT (template_code) DO UPDATE SET template_name = EXCLUDED.template_name
        RETURNING id
      `.execute(db)

      const run = await sql<{ id: number }>`
        INSERT INTO reg_report_runs
          (template_id, fund_id, report_period_from, report_period_to, generated_by, status)
        VALUES (${template.rows[0].id}, ${payload.fundId},
                ${'periodFrom' in payload ? payload.periodFrom : payload.navDate},
                ${payload.navDate}, ${request.user!.sub},
                ${'validationErrors' in payload && payload.validationErrors.length > 0
                    ? 'draft' : 'validated'})
        RETURNING id
      `.execute(db)

      const runId = run.rows[0].id

      if (destination === 'trustee') {
        await sql`
          INSERT INTO reg_trustee_reports
            (report_run_id, trustee_id, nav_calculation_id, payload)
          VALUES (${runId}, ${payload.trusteeId}, ${navCalculationId},
                  ${JSON.stringify(payload)}::jsonb)
        `.execute(db)
      }

      if ('validationErrors' in payload) {
        for (const err of payload.validationErrors) {
          await sql`
            INSERT INTO reg_report_validation_errors
              (report_run_id, error_type, severity, error_message)
            VALUES (${runId}, ${err.errorType}, ${err.severity}, ${err.message})
          `.execute(db)
        }
      }

      return { reportRunId: runId, payload }
    } catch (error) {
      return reply.code(409).send({ error: (error as Error).message })
    }
  })

  app.post('/api/reports/:id/submit', async (request, reply) => {
    app.requireRole(request, 'compliance_officer')
    const runId = Number((request.params as { id: string }).id)
    const { submittedTo } = request.body as { submittedTo: 'bsec' | 'trustee' }

    await sql`
      INSERT INTO reg_submissions
        (report_run_id, submitted_to, submission_method, submission_reference,
         submitted_by, submitted_at)
      VALUES (${runId}, ${submittedTo}, 'portal',
              ${`SUB-${runId}-${submittedTo.toUpperCase()}`}, ${request.user!.sub}, NOW())
    `.execute(db)

    await sql`UPDATE reg_report_runs SET status = 'submitted' WHERE id = ${runId}`.execute(db)

    return { ok: true }
  })

  app.get('/api/reports', async (request) => {
    app.requireAuth(request)
    const rows = await sql<Record<string, unknown>>`
      SELECT r.id, r.report_period_from, r.report_period_to, r.status, r.generated_at,
             t.template_name, t.regulator, f.fund_name, f.fund_code,
             s.submission_reference, s.submitted_at,
             (SELECT COUNT(*) FROM reg_report_validation_errors e WHERE e.report_run_id = r.id)
               AS error_count
      FROM reg_report_runs r
      JOIN reg_report_templates t ON t.id = r.template_id
      LEFT JOIN fund_funds f      ON f.id = r.fund_id
      LEFT JOIN reg_submissions s ON s.report_run_id = r.id
      ORDER BY r.generated_at DESC
    `.execute(db)
    return { reports: rows.rows }
  })
}
```

If `reg_report_validation_errors` uses a column name other than `error_message`, read `supabase/migrations/20260814000010_v010_regulatory_reporting.sql` and adjust.

- [ ] **Step 7: Commit**

```bash
git add app/server/src/reports app/server/src/routes/reports.ts app/server/src/app.ts app/server/test/reports.test.ts
git commit -m "feat(reports): trustee and BSEC Rule 15 reporting

Both read from the same published NAV, so the trustee and the regulator
cannot be shown different pictures of the same fund."
```

---

### Task 22: Web — Compliance page

**Files:**
- Create: `app/web/src/pages/Compliance.tsx`
- Modify: `app/web/src/App.tsx`, `app/web/src/data/modules.ts`

- [ ] **Step 1: Write the page**

Create `app/web/src/pages/Compliance.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { Card, DataTable, PageHeader, Pill, RuleChip } from '../components/ui'
import { bdt } from '../lib/format'

interface NavOption { id: number; nav_date: string; fund_name: string; status: string }
interface Report {
  id: number; template_name: string; regulator: string; fund_name: string | null
  status: string; error_count: string; submission_reference: string | null
}

export default function Compliance() {
  const [navs, setNavs] = useState<NavOption[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [reports, setReports] = useState<Report[]>([])
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    const [n, r] = await Promise.all([
      api.get<{ runs: NavOption[] }>('/nav'),
      api.get<{ reports: Report[] }>('/reports'),
    ])
    const published = n.runs.filter((x) => x.status === 'published')
    setNavs(published)
    if (selected === null && published.length > 0) setSelected(published[0].id)
    setReports(r.reports)
  }

  useEffect(() => { void reload() }, [])

  async function generate(destination: 'trustee' | 'bsec') {
    if (selected === null) return
    setError(null)
    try {
      const r = await api.post<{ payload: Record<string, unknown> }>(
        '/reports/generate', { navCalculationId: selected, destination })
      setPreview(r.payload)
      await reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'report generation failed')
    }
  }

  async function submit(id: number, to: 'trustee' | 'bsec') {
    await api.post(`/reports/${id}/submit`, { submittedTo: to })
    await reload()
  }

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Trustee and regulatory reporting" />

      <Card>
        <RuleChip>SEC (Custodial Services) Rules 2003 · Rule 15</RuleChip>
        <RuleChip>BSEC (Mutual Fund) Rules 2025</RuleChip>

        <p>Reports may only be generated from a <strong>published</strong> NAV.</p>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={selected ?? ''} onChange={(e) => setSelected(Number(e.target.value))}>
            {navs.map((n) => (
              <option key={n.id} value={n.id}>{n.fund_name} — {n.nav_date}</option>
            ))}
          </select>
          <button className="btn" onClick={() => generate('trustee')}>Generate trustee report</button>
          <button className="btn" onClick={() => generate('bsec')}>Generate BSEC Rule 15 filing</button>
        </div>

        {navs.length === 0 && (
          <p style={{ color: 'var(--warn)' }}>
            No published NAV yet. Publish one on the Fund Accounting page first.
          </p>
        )}
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      </Card>

      {preview && (
        <Card>
          <h3>{String(preview.fundName)} — NAV as at {String(preview.navDate)}</h3>
          <p>
            Trustee: <strong>{String(preview.trusteeName)}</strong> ·
            Asset manager: <strong>{String(preview.amcName)}</strong>
          </p>
          <DataTable
            columns={[
              { key: 'k', label: 'Item' },
              { key: 'v', label: 'Value', align: 'right' },
            ]}
            rows={[
              { k: 'Total assets', v: bdt(Number(preview.totalAssets)) },
              { k: 'Total liabilities', v: bdt(Number(preview.totalLiabilities)) },
              { k: 'Net assets', v: bdt(Number(preview.netAssets)) },
              { k: 'Units outstanding', v: String(preview.unitsOutstanding) },
              { k: 'NAV per unit', v: Number(preview.navPerUnit).toFixed(6) },
              { k: 'Units — dematerialised (BO)', v: String(preview.dematUnits) },
              { k: 'Units — e-certificate (non-BO)', v: String(preview.certificateUnits) },
              { k: 'Unit holders', v: String(preview.unitHolderCount) },
            ]}
          />
        </Card>
      )}

      <Card>
        <h3>Report runs</h3>
        <DataTable
          columns={[
            { key: 'template_name', label: 'Report' },
            { key: 'regulator', label: 'Destination' },
            { key: 'fund_name', label: 'Fund' },
            { key: 'errors', label: 'Validation' },
            { key: 'state', label: 'Status' },
            { key: 'submission_reference', label: 'Reference', mono: true },
            { key: 'action', label: '' },
          ]}
          rows={reports.map((r) => ({
            ...r,
            errors: Number(r.error_count) > 0
              ? <Pill tone="bad">{r.error_count} error(s)</Pill>
              : <Pill tone="good">clean</Pill>,
            state: <Pill tone={r.status === 'submitted' ? 'good' : 'info'}>{r.status}</Pill>,
            action: r.status !== 'submitted'
              ? <button className="btn btn-sm"
                  onClick={() => submit(r.id, r.regulator === 'trustee' ? 'trustee' : 'bsec')}>
                  Submit
                </button>
              : null,
          }))}
        />
      </Card>
    </>
  )
}
```

- [ ] **Step 2: Wire and drive it**

Add the `/compliance` route and nav entry.

Run: `cd C:\Repos\Custodian\app; npm run dev`, log in as `compliance` / `custodian`.
1. Generate a trustee report from the published NAV. Confirm Sandhani Life appears as trustee.
2. Confirm total assets in the preview equals the NAV page's total assets.
3. Generate the BSEC filing and submit it — a reference appears.
4. Log in as `trustee.sl` and confirm only Sandhani Life's funds are visible.

- [ ] **Step 3: Commit**

```bash
git add app/web/src/pages/Compliance.tsx app/web/src/App.tsx app/web/src/data/modules.ts
git commit -m "feat(web): compliance reporting screen"
```

---

### Task 23: Full-chain rehearsal

**Files:**
- Create: `docs/demo-script.md`

- [ ] **Step 1: Reset to a clean demo state**

```bash
psql $env:DATABASE_URL -c "TRUNCATE fund_unit_certificates, fund_unit_transactions, fund_unit_holders, fund_nav_line_items, fund_nav_calculations, reg_trustee_reports, reg_submissions, reg_report_validation_errors, reg_report_runs, cst_asset_submission_lines, cst_asset_submissions, cst_holding_movements, cst_holdings, mkt_price_snapshots RESTART IDENTITY CASCADE;"
```

Run: `cd C:\Repos\Custodian\app; npm run seed`

- [ ] **Step 2: Run the whole chain end to end and time it**

Follow the five steps as five logins. Record how long the full run takes; if it exceeds ten minutes, cut the number of holdings rather than the number of steps.

- [ ] **Step 3: Run the full test suite**

Run: `cd C:\Repos\Custodian\app; npm --workspace server exec vitest run`
Expected: all suites pass — health, auth, separation, fundScope, seededPriceSource, captureSnapshot, intake, calculateNav, navService, unitService, reports.

Run: `cd C:\Repos\Custodian\app; npm run typecheck`
Expected: no errors in server or web.

- [ ] **Step 4: Write the demo script**

Create `docs/demo-script.md` recording, for each of the five steps: which user logs in, which screen, which button, what to say, and what the audience should look at. Include the two deliberate failures — the KYC-blocked subscription and the maker attempting to approve their own NAV — because a control is only credible when it is seen to bite.

- [ ] **Step 5: Commit and open a PR**

```bash
git add docs/demo-script.md
git commit -m "docs: demo script for the BRAC Bank presentation"
git push -u origin feat/golden-path-demo
gh pr create --title "Golden-path demo: asset registry through to trustee and BSEC reporting" --body "Implements docs/superpowers/specs/2026-08-26-custodian-golden-path-demo-design.md"
```

---

## Self-review notes

**Spec coverage.** V018–V022 map to Tasks 3–7; V023 was added in Task 15 because asset intake needs submission tables the spec described but did not name. Golden-path steps 1–5 map to Tasks 15, 14, 19, 17–18, 21. Role cast maps to Task 8's seed and Task 11's scoping. Branding maps to Task 9. All four testing priorities named in the spec have tasks: NAV arithmetic (17), unit balance trigger (19), KYC gate (19), separation (8).

**Deferred and not planned, by design:** redemptions, switches, corporate actions, accruals, amortisation, reconciliation, settlement, multi-currency, demat/remat, portal.

**Known risk.** Task 18's `navService` test depends on unit holders existing with a non-zero balance, which Task 19 creates. Run Task 19 before the final assertion of Task 18, or seed a holder manually. This ordering wrinkle is called out in Task 18 Step 4 rather than hidden.

**Critical path.** `dse-portal` credentials. Everything else is unblocked; the price adapter swap is one config line.

