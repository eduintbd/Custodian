# Custodian ERP — Application Layer Dependencies Design Spec

**Date:** 2026-08-14
**Status:** Approved
**Scope:** Dependency manifests and toolchain for `app/server` and `app/web`, plus the schema changes and migration restructure required to host the existing PostgreSQL schema on Supabase.

**Explicitly out of scope:** application source code. No route handlers, no React components, no `shadcn init`. The deliverable is manifests, config, SQL, and a resolved `node_modules` — not a running app.

---

## 1. Context

The repository currently contains a complete database layer and nothing else:

- `db/migrations/V001`–`V015` — 100 tables across 12 modules, plain DDL, no ORM
- `db/tests/t001`–`t015` — pgTAP verification scripts
- `db/seed/seed_reference_data.sql`
- `app/package.json` — an untracked npm workspaces manifest declaring `server` and `web` workspaces that do not exist

The root manifest already constrains the design. It requires `server` to expose `dev`, `start`, `build`, `typecheck`, `migrate`, `seed`, and `web` to expose `dev`, `build`, `typecheck`. Node `>=20`. These script names are fixed; the sub-manifests must satisfy them.

Deployment target is Supabase project `yzabfydoukmrjiidnaaw`.

---

## 2. Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Server framework | Fastify 5 | Schema-first, first-class TypeScript, fast. Plugin model suits per-module route registration across 12 domains. |
| Data access | `pg` + Kysely | Typed query builder, not an ORM. SQL stays SQL, honouring the "no ORM" decision in the schema spec, while giving compile-time column safety over 100 tables. |
| Type generation | `kysely-codegen` | Types generated from the live schema, so `db/migrations` remains the single source of truth. No hand-maintained table definitions. |
| Web framework | Next.js 16 (App Router) | User decision. Consumes the Fastify API over HTTP. |
| UI layer | Tailwind 4 + shadcn/ui | Components generated into the repo (Radix primitives underneath). Accessible, owned source. |
| Dense tables | `@tanstack/react-table` | shadcn's table is presentational only; custody/settlement/reconciliation grids need sorting, filtering, pagination. |
| Auth | Supabase Auth | User decision. Replaces the argon2 + local-password plan. |
| File storage | Supabase Storage | Fills the "filesystem or object storage" gap the schema spec left open for `doc_documents.storage_path`. |
| Migration tooling | Supabase CLI (`supabase db push`) | User decision. Provides remote migration tracking. Replaces `db/run_migrations.sh`. |
| API exposure | RLS enabled, deny-all | Supabase exposes `public` via PostgREST with RLS off by default. Unacceptable for a custodial system. |
| TypeScript | `^7` with `^5.9` fallback | 7.0.2 is `latest` (native compiler). `@types/*` and `eslint-config-next` may lag; fallback is pre-authorised. |

### 2.1 Rejected alternatives

- **Express + raw SQL** — no compile-time checking that a query matches the 100-table schema.
- **Drizzle ORM** — wants to own the schema; would duplicate table definitions alongside `db/migrations/V001`–`V015`.
- **Vite SPA** — rejected in favour of Next.js by user decision, despite the overlap with Fastify noted below.
- **Moving the schema out of `public`** — strongest PostREST isolation, but touches all 15 migration files and requires a `search_path` prefix everywhere.

### 2.2 Accepted tension

Next.js ships its own server runtime, which overlaps the Fastify API. This is a deliberate user decision, made with the overlap flagged. The boundary is fixed to keep it from becoming ambiguous:

**`app/web` is an HTTP client of `app/server`. It never opens a database connection.** No `pg`, no Kysely, no service-role key in the web workspace. Data reaches the browser only through Fastify routes. Next.js Route Handlers and Server Components may call the API but must not query Postgres directly.

---

## 3. File Layout

```
app/
├── package.json              (exists — unchanged)
├── .gitignore                (exists — unchanged)
├── package-lock.json         (new — generated)
├── node_modules/             (new — generated, gitignored)
├── server/
│   ├── package.json          (new)
│   ├── tsconfig.json         (new)
│   └── .env.example          (new)
└── web/
    ├── package.json          (new)
    ├── tsconfig.json         (new)
    └── .env.example          (new)

supabase/
├── config.toml               (new — from `supabase init`)
└── migrations/               (new — see §6)
    ├── 20260814000001_v001_core_tables.sql
    ├── ...
    ├── 20260814000015_v015_indexes.sql
    ├── 20260814000016_v016_enable_rls.sql
    └── 20260814000017_v017_auth_user_link.sql

db/
├── migrations/               (retired — see §6)
├── run_migrations.sh         (retired — see §6)
├── tests/                    (retained)
├── seed/                     (retained)
└── run_tests.sh              (retained)
```

---

## 4. `app/server` — Dependencies

### Runtime

| Package | Purpose |
|---|---|
| `fastify` ^5 | HTTP server |
| `@fastify/cors` | Cross-origin access from the Next.js app |
| `@fastify/helmet` | Security headers |
| `@fastify/jwt` | Verifies Supabase-issued JWTs against the project JWT secret |
| `@fastify/rate-limit` | Request throttling |
| `pg` ^8 | PostgreSQL driver |
| `kysely` ^0.29 | Typed query builder |
| `zod` ^4 | Request/response validation |
| `@supabase/supabase-js` ^2 | Auth admin operations and Storage |
| `pino` | Structured logging |
| `pino-pretty` | Development log formatting |

### Development

| Package | Purpose |
|---|---|
| `typescript` ^7 | Compiler |
| `tsx` | Watch-mode execution for `dev` |
| `@types/node`, `@types/pg` | Type definitions |
| `kysely-codegen` | Generates Kysely types from the live schema |
| `supabase` | CLI as a devDependency — no global install required |
| `vitest` | Test runner |

`argon2` is **not** included. Supabase Auth owns password hashing; see §7.

### Scripts

| Script | Command | Note |
|---|---|---|
| `dev` | `tsx watch src/index.ts` | |
| `build` | `tsc` | |
| `start` | `node dist/index.js` | Satisfies the root `start` script |
| `typecheck` | `tsc --noEmit` | See §9 — fails until source exists |
| `test` | `vitest run` | |
| `migrate` | `supabase db push` | Replaces the root script's former meaning |
| `seed` | `supabase db execute --file ../../db/seed/seed_reference_data.sql` | Exact invocation verified against the installed CLI version during implementation |
| `codegen` | `kysely-codegen --out-file src/db/types.ts` | Reads `DATABASE_URL` |

### Environment (`.env.example`)

```
DATABASE_URL=              # Supabase Postgres connection string (pooler)
SUPABASE_URL=https://yzabfydoukmrjiidnaaw.supabase.co
SUPABASE_SERVICE_ROLE_KEY= # server only — never sent to the browser
SUPABASE_JWT_SECRET=       # verifies incoming access tokens
SUPABASE_ACCESS_TOKEN=     # CLI auth for db push
PORT=3001
LOG_LEVEL=info
```

---

## 5. `app/web` — Dependencies

### Runtime

| Package | Purpose |
|---|---|
| `next` ^16 | Framework (App Router) |
| `react`, `react-dom` ^19 | |
| `@tanstack/react-query` | Server state, caching, mutations |
| `@tanstack/react-table` | Data grids |
| `react-hook-form`, `zod`, `@hookform/resolvers` | Forms and validation |
| `tailwindcss` ^4, `@tailwindcss/postcss` | Styling |
| `clsx`, `tailwind-merge`, `class-variance-authority` | shadcn/ui class composition primitives |
| `lucide-react` | Icons |
| `recharts` | Charts |
| `date-fns` | Date formatting |
| `@supabase/supabase-js`, `@supabase/ssr` | Browser and server session handling |

### Development

`typescript` ^7, `@types/react`, `@types/react-dom`, `@types/node`, `eslint`, `eslint-config-next`, `vitest`, `@testing-library/react`.

### Scripts

`dev` (`next dev`), `build` (`next build`), `start` (`next start`), `typecheck` (`tsc --noEmit`), `lint` (`eslint`), `test` (`vitest run`).

### Environment (`.env.example`)

```
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_SUPABASE_URL=https://yzabfydoukmrjiidnaaw.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

The service-role key must never appear in this workspace.

### shadcn/ui

`shadcn` is a code generator, not a runtime dependency. Its required primitives are declared above, but `shadcn init` is **not** run — that generates application code, which is out of scope.

---

## 6. Migration Restructure

The Supabase CLI expects `supabase/migrations/<timestamp>_<name>.sql`. The existing `V001`–`V015` naming is incompatible.

**Approach:** `git mv` each migration into `supabase/migrations/` with a timestamp prefix that preserves the V-number and original name — `V001_core_tables.sql` becomes `20260814000001_v001_core_tables.sql`, through `20260814000015_v015_indexes.sql`. File contents are unmodified.

`supabase/migrations/` becomes the single source of truth. `db/run_migrations.sh` is deleted; its `psql`-against-localhost assumptions no longer apply. `db/tests/`, `db/seed/`, and `db/run_tests.sh` are retained unchanged — pgTAP tests still run against whatever database is reachable.

Rejected alternative: thin CLI-side files that `\i` the originals. The `\i` directive is psql-side and behaves unreliably under `db push`.

---

## 7. New Migrations

### V016 — Enable RLS, deny all

Supabase serves everything in `public` through PostgREST, and tables created without RLS are readable and writable via the anon key. Applying V001–V015 unchanged would expose `core_users.password_hash`, the `aml_` KYC tables, `hr_payroll` records, and all client holdings to the internet.

V016 runs `ALTER TABLE <t> ENABLE ROW LEVEL SECURITY` on all 100 tables and creates **no policies**. With RLS on and no policies, PostgREST returns empty result sets for `anon` and `authenticated` roles. The Fastify server connects with the service role, which bypasses RLS entirely, so application behaviour is unaffected.

Policies are added later, per table, only where the client portal requires direct browser access.

### V017 — Link `core_users` to `auth.users`

Supabase Auth owns identities in `auth.users` (UUID primary key, its own credential storage). `core_users` uses a `BIGSERIAL` id that nearly every other table references by foreign key, so it cannot be replaced.

```sql
ALTER TABLE core_users
  ADD COLUMN auth_user_id UUID UNIQUE REFERENCES auth.users(id),
  ALTER COLUMN password_hash DROP NOT NULL;
```

`core_users` remains the application-domain user — roles, permissions, and all existing foreign keys intact. `auth.users` becomes the credential store. `password_hash` is retained but unused, left nullable rather than dropped so the change is reversible.

`auth_user_id` is nullable: service accounts and historical user records may have no corresponding Auth identity.

---

## 8. Execution Boundary

The implementation performs: manifest creation, `npm install` at `app/`, the §6 restructure, and authoring V016/V017.

It does **not** run `supabase db push`, `supabase link`, or any other write against project `yzabfydoukmrjiidnaaw`. Pushing schema to a live database is a one-way operation requiring separate explicit confirmation.

### 8.1 The GitHub integration is the deploy mechanism

The Supabase GitHub integration is connected to `eduintbd/Custodian` and watches **`main`, targeting the production database**. Supabase Branching is not enabled, so there is no preview database and no validation step.

This means running no CLI command is not, by itself, a safety guarantee. Once files exist in `supabase/migrations/` and reach `main`, all 17 migrations apply to production automatically. **Creating the migration files and merging to `main` is the deploy.**

Consequences, binding on the implementation:

- All work lands on `feat/app-layer-dependencies`. Nothing is committed to `main`.
- `main` is left at `8e36598`. The spec commit was moved off it for this reason.
- The branch may be pushed to GitHub and a pull request opened. Pushing a non-`main` branch does not trigger the integration.
- **Merging the pull request is the user's action, not the implementation's.** That merge is the moment the schema reaches the live database.
- The pull request description must state plainly that merging deploys 100 tables plus RLS and auth-link changes to production.

Rejected: relying on `supabase db push` being withheld. Under this configuration the git workflow bypasses it entirely.

### Credential handling

Secrets are never pasted into conversation. The access token and database password go into `app/server/.env`, which `app/.gitignore` already excludes. Values are read from that file and never echoed to output.

### Preconditions for the eventual push

- `app/server/.env` populated
- Project `yzabfydoukmrjiidnaaw` confirmed empty. If `public` already contains objects, `db push` behaviour changes and the existing state must be inspected first.

---

## 9. Verification

Because no source code exists, `npm run typecheck` **cannot pass** — `tsc` reports "no inputs were found" against an empty `src/`. This is inherent to the scope, not a defect.

Achievable verification:

- `npm install` at `app/` completes with no unresolved peer conflicts
- `npm ls` reports a clean tree for both workspaces
- `npx tsc --version` runs from each workspace
- `npx next --version` runs from `app/web`
- `npx supabase --version` runs from `app/server`
- `git status` shows the V001–V015 moves as renames, not delete/add pairs, confirming content is unmodified
- V016 and V017 parse — validated by review, since no database is reachable at this stage

### TypeScript 7 fallback

If `npm install` produces peer conflicts or `tsc --version` fails under `typescript@^7`, downgrade both workspaces to `^5.9`, re-install, and report the reason. This fallback is pre-authorised and does not require re-approval.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| TypeScript 7 ecosystem lag | Pre-authorised `^5.9` fallback (§9) |
| Supabase CLI seed/execute subcommand naming varies by version | Verify against the installed version during implementation; adjust the `seed` script accordingly |
| `auth.users` may not be alterable by FK from `public` on some Supabase configurations | V017 is the last migration; if the FK is rejected, fall back to a plain `UUID UNIQUE` column with no constraint and record the deviation |
| Next.js/Fastify boundary erosion | Stated as a hard rule in §2.2: no database dependencies in `app/web` |
| RLS deny-all breaks a future client-portal feature | Intended. Policies are added deliberately, per table, when a feature needs them |
| An accidental commit to `main` deploys schema to production | All work confined to `feat/app-layer-dependencies`; `main` held at `8e36598` (§8.1) |
| No preview database to validate migrations before production | Supabase Branching is off. Migrations are reviewed statically; enabling Branching would remove this risk and is worth considering separately |
