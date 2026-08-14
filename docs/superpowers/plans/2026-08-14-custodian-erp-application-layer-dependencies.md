# Custodian ERP Application Layer Dependencies — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the dependency manifests and toolchain for `app/server` and `app/web`, restructure the SQL migrations for the Supabase CLI, and add two migrations (RLS lockdown, Auth linkage) — without deploying anything to the live database.

**Architecture:** Two npm workspaces under the existing `app/package.json`. `app/server` is a Fastify API talking to Supabase Postgres through `pg` + Kysely. `app/web` is a Next.js 16 client of that API and never opens a database connection. The 15 existing migrations move to `supabase/migrations/` with timestamp names so the Supabase CLI and the GitHub integration can track them, joined by V016 and V017.

**Tech Stack:** Node 24 / npm 11, TypeScript 7 (fallback 5.9), Fastify 5, `pg` 8, Kysely, Zod 4, Next.js 16, React 19, Tailwind 4, Supabase CLI + `@supabase/supabase-js`.

---

## Critical Safety Constraint

The Supabase GitHub integration watches **`main`** and targets the **production** database, with Branching disabled. Files landing in `supabase/migrations/` on `main` deploy automatically.

- All work happens on `feat/app-layer-dependencies`, already checked out.
- **Never commit to `main`.** It is held at `8e36598`.
- **Never run** `supabase db push`, `supabase link`, or `supabase db execute`.
- Pushing the feature branch is safe. Merging the PR is the user's decision and is out of scope for this plan.

Verify before starting:

```bash
cd /c/Repos/Custodian && git branch --show-current
```
Expected: `feat/app-layer-dependencies`

---

## File Structure

| Path | Responsibility |
|---|---|
| `app/server/package.json` | Server dependency manifest + scripts satisfying the root workspace scripts |
| `app/server/tsconfig.json` | Server compiler config — NodeNext modules, strict |
| `app/server/.env.example` | Documents required server secrets; real `.env` is gitignored |
| `app/web/package.json` | Web dependency manifest + Next.js scripts |
| `app/web/tsconfig.json` | Web compiler config — bundler resolution, JSX preserve, Next plugin |
| `app/web/.env.example` | Documents public web config |
| `supabase/config.toml` | Supabase CLI project config |
| `supabase/migrations/2026081400000{1..15}_v0{01..15}_*.sql` | The existing 15 migrations, contents unmodified |
| `supabase/migrations/20260814000016_v016_enable_rls.sql` | RLS on all 102 tables, no policies |
| `supabase/migrations/20260814000017_v017_auth_user_link.sql` | `core_users.auth_user_id` → `auth.users` |
| `db/migrations/`, `db/run_migrations.sh` | Deleted — superseded |
| `db/tests/`, `db/seed/`, `db/run_tests.sh` | Retained, unmodified |

---

### Task 1: Server manifest and TypeScript config

**Files:**
- Create: `app/server/package.json`
- Create: `app/server/tsconfig.json`
- Create: `app/server/.env.example`

- [ ] **Step 1: Create `app/server/package.json`**

```json
{
  "name": "server",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Custodian ERP API — Fastify over Supabase PostgreSQL",
  "main": "dist/index.js",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "codegen": "kysely-codegen --out-file src/db/types.ts"
  },
  "dependencies": {
    "@fastify/cors": "^11.0.0",
    "@fastify/helmet": "^13.0.0",
    "@fastify/jwt": "^9.0.0",
    "@fastify/rate-limit": "^10.0.0",
    "@supabase/supabase-js": "^2.0.0",
    "fastify": "^5.12.0",
    "kysely": "^0.29.5",
    "pg": "^8.23.0",
    "pino": "^9.0.0",
    "zod": "^4.4.3"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "@types/pg": "^8.11.0",
    "kysely-codegen": "^0.19.0",
    "pino-pretty": "^13.0.0",
    "supabase": "^2.0.0",
    "tsx": "^4.19.0",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  },
  "engines": {
    "node": ">=20"
  }
}
```

Note: `migrate` and `seed` scripts are **deliberately omitted**. The root `app/package.json` delegates to them, but any implementation would wrap `supabase db push` / `db execute`, which the safety constraint forbids. Task 8 records this gap in the PR description. Adding them is a follow-up, once the user has decided when production deploys happen.

- [ ] **Step 2: Create `app/server/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023"],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "rootDir": "src",
    "outDir": "dist",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "declaration": true,
    "sourceMap": true
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: Create `app/server/.env.example`**

```
# Supabase Postgres — use the connection pooler URI for the app
DATABASE_URL=

# Supabase project
SUPABASE_URL=https://yzabfydoukmrjiidnaaw.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_SECRET=

# Supabase CLI authentication (never committed)
SUPABASE_ACCESS_TOKEN=

# Server
PORT=3001
LOG_LEVEL=info
```

- [ ] **Step 4: Verify the JSON parses**

Run:
```bash
cd /c/Repos/Custodian && node -e "JSON.parse(require('fs').readFileSync('app/server/package.json','utf8')); JSON.parse(require('fs').readFileSync('app/server/tsconfig.json','utf8')); console.log('ok')"
```
Expected: `ok`

- [ ] **Step 5: Commit**

```bash
cd /c/Repos/Custodian
git add app/server/package.json app/server/tsconfig.json app/server/.env.example
git commit -m "feat(server): add dependency manifest and TypeScript config"
```

---

### Task 2: Web manifest and TypeScript config

**Files:**
- Create: `app/web/package.json`
- Create: `app/web/tsconfig.json`
- Create: `app/web/.env.example`

- [ ] **Step 1: Create `app/web/package.json`**

```json
{
  "name": "web",
  "version": "0.1.0",
  "private": true,
  "description": "Custodian ERP web client — Next.js over the Fastify API",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "typecheck": "tsc --noEmit",
    "lint": "eslint",
    "test": "vitest run"
  },
  "dependencies": {
    "@hookform/resolvers": "^5.0.0",
    "@supabase/ssr": "^0.6.0",
    "@supabase/supabase-js": "^2.0.0",
    "@tanstack/react-query": "^5.0.0",
    "@tanstack/react-table": "^8.20.0",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "date-fns": "^4.1.0",
    "lucide-react": "^0.460.0",
    "next": "^16.3.1",
    "react": "^19.2.8",
    "react-dom": "^19.2.8",
    "react-hook-form": "^7.53.0",
    "recharts": "^2.13.0",
    "tailwind-merge": "^2.5.0",
    "zod": "^4.4.3"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4.3.3",
    "@testing-library/react": "^16.0.0",
    "@types/node": "^24.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "eslint": "^9.0.0",
    "eslint-config-next": "^16.3.1",
    "tailwindcss": "^4.3.3",
    "typescript": "^7.0.2",
    "vitest": "^4.1.10"
  },
  "engines": {
    "node": ">=20"
  }
}
```

- [ ] **Step 2: Create `app/web/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["DOM", "DOM.Iterable", "ES2023"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "preserve",
    "strict": true,
    "noEmit": true,
    "allowJs": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "incremental": true,
    "paths": { "@/*": ["./src/*"] },
    "plugins": [{ "name": "next" }]
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `app/web/.env.example`**

```
# Fastify API
NEXT_PUBLIC_API_URL=http://localhost:3001

# Supabase — public values only.
# The service-role key must NEVER appear in this workspace.
NEXT_PUBLIC_SUPABASE_URL=https://yzabfydoukmrjiidnaaw.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

- [ ] **Step 4: Verify the JSON parses**

Run:
```bash
cd /c/Repos/Custodian && node -e "JSON.parse(require('fs').readFileSync('app/web/package.json','utf8')); JSON.parse(require('fs').readFileSync('app/web/tsconfig.json','utf8')); console.log('ok')"
```
Expected: `ok`

- [ ] **Step 5: Verify no database dependency leaked into web**

Run:
```bash
cd /c/Repos/Custodian && grep -E '"(pg|kysely|postgres)"' app/web/package.json; echo "exit=$?"
```
Expected: `exit=1` (no matches). This enforces the §2.2 boundary — if it matches, remove the dependency.

- [ ] **Step 6: Commit**

```bash
cd /c/Repos/Custodian
git add app/web/package.json app/web/tsconfig.json app/web/.env.example
git commit -m "feat(web): add dependency manifest and TypeScript config"
```

---

### Task 3: Install dependencies

**Files:**
- Create: `app/package-lock.json`

- [ ] **Step 1: Install from the workspace root**

Run:
```bash
cd /c/Repos/Custodian/app && npm install
```
Expected: completes and writes `package-lock.json`. Peer warnings are acceptable; `ERESOLVE` errors are not.

- [ ] **Step 2: If `ERESOLVE` mentions `typescript`, apply the pre-authorised fallback**

Only if Step 1 failed on a TypeScript peer conflict. Edit both `app/server/package.json` and `app/web/package.json`, changing `"typescript": "^7.0.2"` to `"typescript": "^5.9.0"`, then:

```bash
cd /c/Repos/Custodian/app && rm -rf node_modules package-lock.json && npm install
```

Record in the PR description that the fallback was used and why. If Step 1 succeeded, skip this step entirely.

- [ ] **Step 3: Verify the dependency tree resolves**

Run:
```bash
cd /c/Repos/Custodian/app && npm ls --workspaces --depth=0
```
Expected: both `server@0.1.0` and `web@0.1.0` listed with no `UNMET DEPENDENCY` lines.

- [ ] **Step 4: Verify the toolchain binaries run**

Run:
```bash
cd /c/Repos/Custodian/app/server && npx tsc --version && npx supabase --version
cd /c/Repos/Custodian/app/web && npx tsc --version && npx next --version
```
Expected: four version strings, no errors.

- [ ] **Step 5: Confirm `node_modules` is not staged**

Run:
```bash
cd /c/Repos/Custodian && git status --short | grep -c node_modules
```
Expected: `0`. `app/.gitignore` already excludes it.

- [ ] **Step 6: Commit**

```bash
cd /c/Repos/Custodian
git add app/package.json app/package-lock.json
git commit -m "chore: install app workspace dependencies"
```

---

### Task 4: Initialise the Supabase CLI project

**Files:**
- Create: `supabase/config.toml`

- [ ] **Step 1: Initialise**

Run:
```bash
cd /c/Repos/Custodian && npx --prefix app/server supabase init
```
Expected: creates `supabase/config.toml` and an empty `supabase/migrations/`. If it prompts about generating VS Code or IntelliJ settings, answer `N`.

- [ ] **Step 2: Confirm no linking or network call occurred**

Run:
```bash
cd /c/Repos/Custodian && ls supabase/ && test ! -f supabase/.temp/project-ref && echo "not linked"
```
Expected: lists `config.toml` and `migrations`, then prints `not linked`. `supabase init` is purely local — if anything indicates a link to `yzabfydoukmrjiidnaaw`, stop and report.

- [ ] **Step 3: Set the project id in `supabase/config.toml`**

Change the `project_id` line at the top of the file to:

```toml
project_id = "Custodian"
```

This is a local label only; it does not link to the remote project.

- [ ] **Step 4: Commit**

```bash
cd /c/Repos/Custodian
git add supabase/config.toml
git commit -m "chore: initialise Supabase CLI project config"
```

---

### Task 5: Move the 15 migrations into `supabase/migrations/`

**Files:**
- Move: `db/migrations/V001..V015_*.sql` → `supabase/migrations/2026081400000N_v0NN_*.sql`
- Delete: `db/run_migrations.sh`

- [ ] **Step 1: Move all 15 files with `git mv`**

Use `git mv` so history is preserved as renames.

```bash
cd /c/Repos/Custodian
git mv db/migrations/V001_core_tables.sql            supabase/migrations/20260814000001_v001_core_tables.sql
git mv db/migrations/V002_document_management.sql    supabase/migrations/20260814000002_v002_document_management.sql
git mv db/migrations/V003_general_ledger.sql         supabase/migrations/20260814000003_v003_general_ledger.sql
git mv db/migrations/V004_custody_safekeeping.sql    supabase/migrations/20260814000004_v004_custody_safekeeping.sql
git mv db/migrations/V005_settlement_clearing.sql    supabase/migrations/20260814000005_v005_settlement_clearing.sql
git mv db/migrations/V006_corporate_actions.sql      supabase/migrations/20260814000006_v006_corporate_actions.sql
git mv db/migrations/V007_fund_custody.sql           supabase/migrations/20260814000007_v007_fund_custody.sql
git mv db/migrations/V008_billing_fees.sql           supabase/migrations/20260814000008_v008_billing_fees.sql
git mv db/migrations/V009_reconciliation.sql         supabase/migrations/20260814000009_v009_reconciliation.sql
git mv db/migrations/V010_regulatory_reporting.sql   supabase/migrations/20260814000010_v010_regulatory_reporting.sql
git mv db/migrations/V011_aml_kyc.sql                supabase/migrations/20260814000011_v011_aml_kyc.sql
git mv db/migrations/V012_client_portal.sql          supabase/migrations/20260814000012_v012_client_portal.sql
git mv db/migrations/V013_hr_payroll.sql             supabase/migrations/20260814000013_v013_hr_payroll.sql
git mv db/migrations/V014_triggers.sql               supabase/migrations/20260814000014_v014_triggers.sql
git mv db/migrations/V015_indexes.sql                supabase/migrations/20260814000015_v015_indexes.sql
```

- [ ] **Step 2: Delete the superseded runner**

`db/run_migrations.sh` hardcodes `psql` against `localhost:5432` and cannot reach Supabase. The CLI replaces it.

```bash
cd /c/Repos/Custodian && git rm db/run_migrations.sh
```

- [ ] **Step 3: Verify all 15 moved and contents are unchanged**

Run:
```bash
cd /c/Repos/Custodian && ls supabase/migrations/ | wc -l && git status --short | grep -c '^R'
```
Expected: `15` and `15`. The second number confirms git recorded renames, not delete/add pairs — proof that no file content changed.

- [ ] **Step 4: Verify `db/migrations/` is empty**

Run:
```bash
cd /c/Repos/Custodian && ls db/migrations/ 2>/dev/null | wc -l
```
Expected: `0`.

- [ ] **Step 5: Commit**

```bash
cd /c/Repos/Custodian
git add -A db/ supabase/
git commit -m "refactor(db): move migrations to supabase/migrations with CLI naming"
```

---

### Task 6: V016 — enable RLS on all tables

**Files:**
- Create: `supabase/migrations/20260814000016_v016_enable_rls.sql`

Supabase serves `public` through PostgREST. Tables created without RLS are readable and writable with the anon key. Without this migration, `core_users.password_hash`, the `aml_` KYC tables, `hr_payroll`, and all client holdings are internet-reachable.

- [ ] **Step 1: Generate the migration from the actual table list**

Generating rather than hand-typing guarantees the list matches the migrations exactly.

```bash
cd /c/Repos/Custodian
{
  echo "-- V016: Enable Row Level Security on all tables."
  echo "--"
  echo "-- Supabase exposes the public schema through PostgREST. Tables without RLS"
  echo "-- are readable and writable via the anon key. This migration enables RLS"
  echo "-- everywhere and creates NO policies, so PostgREST returns empty result"
  echo "-- sets for the anon and authenticated roles."
  echo "--"
  echo "-- The API server connects with the service role, which bypasses RLS, so"
  echo "-- application behaviour is unaffected. Policies are added per table, later,"
  echo "-- only where the client portal needs direct browser access."
  echo ""
  grep -hoiE 'CREATE TABLE (IF NOT EXISTS )?[a-z_]+' supabase/migrations/*_v0*.sql \
    | sed -E 's/.* //' | sort -u \
    | sed -E 's/.*/ALTER TABLE & ENABLE ROW LEVEL SECURITY;/'
} > supabase/migrations/20260814000016_v016_enable_rls.sql
```

- [ ] **Step 2: Verify the count**

Run:
```bash
cd /c/Repos/Custodian && grep -c 'ENABLE ROW LEVEL SECURITY' supabase/migrations/20260814000016_v016_enable_rls.sql
```
Expected: `102`. If the number differs, the table list changed — inspect before continuing.

- [ ] **Step 3: Verify no table was missed**

This compares tables created across V001–V015 against tables covered by V016; the difference must be empty.

```bash
cd /c/Repos/Custodian
diff <(grep -hoiE 'CREATE TABLE (IF NOT EXISTS )?[a-z_]+' supabase/migrations/*_v0*.sql | sed -E 's/.* //' | sort -u) \
     <(grep -oE 'ALTER TABLE [a-z_]+' supabase/migrations/20260814000016_v016_enable_rls.sql | sed -E 's/.* //' | sort -u) \
  && echo "all tables covered"
```
Expected: `all tables covered`.

- [ ] **Step 4: Commit**

```bash
cd /c/Repos/Custodian
git add supabase/migrations/20260814000016_v016_enable_rls.sql
git commit -m "feat(db): V016 enable RLS deny-all on all 102 tables"
```

---

### Task 7: V017 — link `core_users` to `auth.users`

**Files:**
- Create: `supabase/migrations/20260814000017_v017_auth_user_link.sql`

Supabase Auth owns identities in `auth.users` (UUID PK). `core_users` uses a `BIGSERIAL` id referenced by foreign keys across nearly every module, so it cannot be replaced — it gets linked instead.

- [ ] **Step 1: Create the migration**

```sql
-- V017: Link core_users to Supabase Auth identities.
--
-- Supabase Auth owns credentials in auth.users (UUID primary key).
-- core_users keeps its BIGSERIAL id because nearly every other table has a
-- foreign key to it, so the two are linked rather than merged:
--
--   auth.users  = credential store (Supabase Auth)
--   core_users  = application domain user (roles, permissions, FK target)
--
-- auth_user_id is nullable: service accounts and historical records may have
-- no corresponding Auth identity.
--
-- password_hash is retained but no longer populated. It is made nullable
-- rather than dropped so this change is reversible.

ALTER TABLE core_users
  ADD COLUMN auth_user_id UUID UNIQUE REFERENCES auth.users (id);

ALTER TABLE core_users
  ALTER COLUMN password_hash DROP NOT NULL;

COMMENT ON COLUMN core_users.auth_user_id IS
  'Supabase Auth identity. NULL for service accounts and pre-Auth records.';

COMMENT ON COLUMN core_users.password_hash IS
  'Deprecated as of V017. Supabase Auth owns credentials. Retained for rollback.';
```

- [ ] **Step 2: Verify `core_users` has the columns this migration assumes**

Run:
```bash
cd /c/Repos/Custodian && grep -A 12 'CREATE TABLE core_users' supabase/migrations/20260814000001_v001_core_tables.sql
```
Expected: output includes a `password_hash` column declared `NOT NULL`. If `password_hash` is already nullable, delete the second `ALTER TABLE` statement — it would be a no-op.

- [ ] **Step 3: Verify RLS ordering**

V016 must run before V017, and V016 must already cover `core_users`.

```bash
cd /c/Repos/Custodian && grep -c 'ALTER TABLE core_users ENABLE ROW LEVEL SECURITY' supabase/migrations/20260814000016_v016_enable_rls.sql
```
Expected: `1`.

- [ ] **Step 4: Commit**

```bash
cd /c/Repos/Custodian
git add supabase/migrations/20260814000017_v017_auth_user_link.sql
git commit -m "feat(db): V017 link core_users to Supabase auth.users"
```

---

### Task 8: Push the branch and open a pull request

Pushing a non-`main` branch does not trigger the Supabase integration. Merging does — and that is the user's decision, not this plan's.

- [ ] **Step 1: Confirm `main` was never touched**

Run:
```bash
cd /c/Repos/Custodian && git log --oneline -1 main
```
Expected: `8e36598 docs: add BRAC Bank proposal PDF (14 pages, Segoe UI, styled tables)`

If `main` has moved, stop and report — nothing should have been committed to it.

- [ ] **Step 2: Push the feature branch**

```bash
cd /c/Repos/Custodian && git push -u origin feat/app-layer-dependencies
```

- [ ] **Step 3: Open the pull request**

The description must state the deployment consequence in the first line, so it cannot be missed by anyone clicking merge.

```bash
cd /c/Repos/Custodian && gh pr create --base main --title "feat: application layer dependencies and Supabase migration restructure" --body "$(cat <<'EOF'
> **⚠️ Merging this PR deploys schema to the production database.**
> The Supabase GitHub integration watches `main` with Branching disabled. On
> merge, all 17 migrations apply to project `yzabfydoukmrjiidnaaw`
> automatically. There is no preview database and no rollback.

## What this adds

- `app/server` — Fastify 5, `pg` + Kysely, Zod, `@supabase/supabase-js`, Pino
- `app/web` — Next.js 16, React 19, Tailwind 4, TanStack Query/Table
- `supabase/migrations/` — the 15 existing migrations, renamed for the CLI with
  contents unmodified (git records them as renames)
- **V016** — enables RLS on all 102 tables with no policies. Without it, every
  table is readable and writable through the anon key, including
  `core_users.password_hash`, the `aml_` KYC tables, and `hr_payroll`.
- **V017** — adds `core_users.auth_user_id` referencing `auth.users`, and makes
  `password_hash` nullable. Supabase Auth becomes the credential store;
  `core_users` stays the FK target for every other module.

## What this removes

- `db/migrations/` and `db/run_migrations.sh` — the script hardcoded `psql`
  against `localhost:5432` and could not reach Supabase. `db/tests/`,
  `db/seed/`, and `db/run_tests.sh` are unchanged.

## Not included

- No application source code. This is manifests, config, and SQL only.
- `npm run typecheck` cannot pass yet — `tsc` reports no inputs against an
  empty `src/`. Expected at this stage.
- The server has **no `migrate` or `seed` script**. Both would wrap
  `supabase db push` / `db execute` against production, which was deliberately
  left for the user to decide on. The root `app/package.json` still delegates
  to them, so `npm run migrate` fails until they are added.

## Before merging

- [ ] Confirm `public` in `yzabfydoukmrjiidnaaw` is empty
- [ ] Populate `app/server/.env` from `.env.example`
- [ ] Consider enabling Supabase Branching first, so these 17 migrations are
      exercised on a preview database rather than straight against production

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 4: Report the PR URL to the user**

Include: the PR link, whether the TypeScript 7 fallback from Task 3 Step 2 was needed, and a reminder that merge equals deploy.

---

## Verification Summary

Per §9 of the spec, `npm run typecheck` cannot pass — there is no source code. Achievable verification, all covered above:

| Check | Task |
|---|---|
| Manifests are valid JSON | 1.4, 2.4 |
| No database dependency in `app/web` | 2.5 |
| `npm install` resolves cleanly | 3.1, 3.3 |
| Toolchain binaries execute | 3.4 |
| `node_modules` not committed | 3.5 |
| Supabase CLI not linked to the remote project | 4.2 |
| All 15 migrations moved, contents unmodified | 5.3 |
| V016 covers every table | 6.2, 6.3 |
| V017 assumptions hold against V001 | 7.2 |
| `main` never advanced | 8.1 |
