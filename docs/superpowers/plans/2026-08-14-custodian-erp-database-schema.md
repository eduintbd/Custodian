# Custodian ERP Database Schema — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the complete 100-table PostgreSQL database schema for the eduint Custodial ERP, covering all 12 modules plus core infrastructure, with constraints, triggers, indexes, and verification tests.

**Architecture:** Numbered SQL migration files executed in order. Each migration creates one module's tables. A final migration adds cross-cutting triggers and indexes. Verification via pgTAP test scripts that assert table structure, constraints, and FK relationships.

**Tech Stack:** PostgreSQL 16+, pgTAP (testing), psql (CLI), SQL migration files (plain `.sql`, no ORM)

---

## File Structure

```
db/
├── migrations/
│   ├── V001_core_tables.sql
│   ├── V002_document_management.sql
│   ├── V003_general_ledger.sql
│   ├── V004_custody_safekeeping.sql
│   ├── V005_settlement_clearing.sql
│   ├── V006_corporate_actions.sql
│   ├── V007_fund_custody.sql
│   ├── V008_billing_fees.sql
│   ├── V009_reconciliation.sql
│   ├── V010_regulatory_reporting.sql
│   ├── V011_aml_kyc.sql
│   ├── V012_client_portal.sql
│   ├── V013_hr_payroll.sql
│   ├── V014_triggers.sql
│   └── V015_indexes.sql
├── tests/
│   ├── t001_core_test.sql
│   ├── t002_document_management_test.sql
│   ├── t003_general_ledger_test.sql
│   ├── t004_custody_test.sql
│   ├── t005_settlement_test.sql
│   ├── t006_corporate_actions_test.sql
│   ├── t007_fund_custody_test.sql
│   ├── t008_billing_test.sql
│   ├── t009_reconciliation_test.sql
│   ├── t010_regulatory_test.sql
│   ├── t011_aml_kyc_test.sql
│   ├── t012_client_portal_test.sql
│   ├── t013_hr_payroll_test.sql
│   ├── t014_triggers_test.sql
│   └── t015_indexes_test.sql
├── seed/
│   └── seed_reference_data.sql
├── run_migrations.sh
└── run_tests.sh
```

### Migration Order Rationale (FK dependency chain)

1. **Core** — no dependencies; every other module FKs to `core_users`
2. **Document Management** — depends on `core_users`; many modules FK to `doc_documents`
3. **General Ledger** — depends on nothing external; `gl_cost_centres` needed by HR, `gl_journal_entries` needed by corporate actions, fund, billing
4. **Custody & Safekeeping** — depends on `core_users`, `doc_documents`
5. **Settlement** — depends on `cst_custody_accounts`, `cst_assets`
6. **Corporate Actions** — depends on `cst_custody_accounts`, `cst_assets`, `gl_journal_entries`
7. **Fund Custody** — depends on `core_users`, `gl_journal_entries`
8. **Billing** — depends on `cst_clients`, `gl_journal_entries`
9. **Reconciliation** — depends on `core_users`
10. **Regulatory Reporting** — depends on `cst_clients`, `doc_documents`
11. **AML/KYC** — depends on `cst_clients`, `doc_documents`
12. **Client Portal** — depends on `cst_clients`, `doc_documents`
13. **HR & Payroll** — depends on `core_users`, `gl_cost_centres`
14. **Triggers** — depends on all tables existing
15. **Indexes** — depends on all tables existing

---

### Task 1: Project Setup & Migration Runner

**Files:**
- Create: `db/run_migrations.sh`
- Create: `db/run_tests.sh`

- [ ] **Step 1: Create the db directory structure**

```bash
mkdir -p db/migrations db/tests db/seed
```

- [ ] **Step 2: Create the migration runner script**

Create `db/run_migrations.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${CUSTODIAN_DB:-custodian_erp}"
DB_USER="${CUSTODIAN_DB_USER:-postgres}"
DB_HOST="${CUSTODIAN_DB_HOST:-localhost}"
DB_PORT="${CUSTODIAN_DB_PORT:-5432}"

echo "Running migrations against database: $DB_NAME"

for migration in db/migrations/V*.sql; do
  filename=$(basename "$migration")
  echo "  Applying: $filename"
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f "$migration" -v ON_ERROR_STOP=1
  echo "  Done: $filename"
done

echo "All migrations applied successfully."
```

- [ ] **Step 3: Create the test runner script**

Create `db/run_tests.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${CUSTODIAN_DB:-custodian_erp}"
DB_USER="${CUSTODIAN_DB_USER:-postgres}"
DB_HOST="${CUSTODIAN_DB_HOST:-localhost}"
DB_PORT="${CUSTODIAN_DB_PORT:-5432}"

echo "Running schema tests against database: $DB_NAME"

PASS=0
FAIL=0

for test_file in db/tests/t*.sql; do
  filename=$(basename "$test_file")
  echo "  Running: $filename"
  if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f "$test_file" -v ON_ERROR_STOP=1 > /dev/null 2>&1; then
    echo "  PASS: $filename"
    PASS=$((PASS + 1))
  else
    echo "  FAIL: $filename"
    FAIL=$((FAIL + 1))
  fi
done

echo ""
echo "Results: $PASS passed, $FAIL failed"
if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
```

- [ ] **Step 4: Make scripts executable**

```bash
chmod +x db/run_migrations.sh db/run_tests.sh
```

- [ ] **Step 5: Commit**

```bash
git add db/run_migrations.sh db/run_tests.sh
git commit -m "chore: add migration and test runner scripts"
```

---

### Task 2: Core Tables (V001)

**Files:**
- Create: `db/migrations/V001_core_tables.sql`
- Create: `db/tests/t001_core_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t001_core_test.sql`:

```sql
-- Test: Core tables exist with correct structure
DO $$
BEGIN
  -- Table existence checks
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_users')),
    'core_users table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_roles')),
    'core_roles table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_permissions')),
    'core_permissions table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_role_permissions')),
    'core_role_permissions table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_user_roles')),
    'core_user_roles table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_audit_log')),
    'core_audit_log table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_approval_requests')),
    'core_approval_requests table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_notifications')),
    'core_notifications table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_settings')),
    'core_settings table should exist';

  -- Unique constraint checks
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'core_users' AND constraint_type = 'UNIQUE'
  )), 'core_users should have unique constraints';

  -- Column type checks for audit_log JSONB
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'core_audit_log' AND column_name = 'old_data'),
    'core_audit_log.old_data should be JSONB';
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'core_audit_log' AND column_name = 'new_data'),
    'core_audit_log.new_data should be JSONB';

  -- Check constraint on audit_log.action
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints cc
    JOIN information_schema.constraint_column_usage ccu ON cc.constraint_name = ccu.constraint_name
    WHERE ccu.table_name = 'core_audit_log' AND ccu.column_name = 'action'
  )), 'core_audit_log.action should have a CHECK constraint';

  -- Check constraint on approval_requests.status
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints cc
    JOIN information_schema.constraint_column_usage ccu ON cc.constraint_name = ccu.constraint_name
    WHERE ccu.table_name = 'core_approval_requests' AND ccu.column_name = 'status'
  )), 'core_approval_requests.status should have a CHECK constraint';

  -- Composite PK on core_role_permissions
  ASSERT (SELECT COUNT(*) = 2 FROM information_schema.key_column_usage
    WHERE table_name = 'core_role_permissions' AND constraint_name LIKE '%pkey%'),
    'core_role_permissions should have a composite PK of 2 columns';

  -- Composite PK on core_user_roles
  ASSERT (SELECT COUNT(*) = 2 FROM information_schema.key_column_usage
    WHERE table_name = 'core_user_roles' AND constraint_name LIKE '%pkey%'),
    'core_user_roles should have a composite PK of 2 columns';

  RAISE NOTICE 'All core table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t001_core_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL — tables don't exist yet.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V001_core_tables.sql`:

```sql
-- V001: Core / Cross-Cutting Tables
-- Prefix: core_
-- Dependencies: none

BEGIN;

-- ============================================================
-- core_users: System users (internal staff)
-- ============================================================
CREATE TABLE core_users (
    id              BIGSERIAL       PRIMARY KEY,
    username        VARCHAR(100)    UNIQUE NOT NULL,
    email           VARCHAR(255)    UNIQUE NOT NULL,
    password_hash   VARCHAR(255)    NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_roles: Named roles for RBAC
-- ============================================================
CREATE TABLE core_roles (
    id              BIGSERIAL       PRIMARY KEY,
    name            VARCHAR(100)    UNIQUE NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_permissions: Granular permissions
-- ============================================================
CREATE TABLE core_permissions (
    id              BIGSERIAL       PRIMARY KEY,
    code            VARCHAR(100)    UNIQUE NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_role_permissions: Role ↔ Permission mapping
-- ============================================================
CREATE TABLE core_role_permissions (
    role_id         BIGINT          NOT NULL REFERENCES core_roles(id) ON DELETE RESTRICT,
    permission_id   BIGINT          NOT NULL REFERENCES core_permissions(id) ON DELETE RESTRICT,
    PRIMARY KEY (role_id, permission_id)
);

-- ============================================================
-- core_user_roles: User ↔ Role mapping
-- ============================================================
CREATE TABLE core_user_roles (
    user_id         BIGINT          NOT NULL REFERENCES core_users(id) ON DELETE RESTRICT,
    role_id         BIGINT          NOT NULL REFERENCES core_roles(id) ON DELETE RESTRICT,
    PRIMARY KEY (user_id, role_id)
);

-- ============================================================
-- core_audit_log: Centralized, append-only audit trail
-- ============================================================
CREATE TABLE core_audit_log (
    id              BIGSERIAL       PRIMARY KEY,
    table_name      VARCHAR(100)    NOT NULL,
    record_id       BIGINT          NOT NULL,
    action          VARCHAR(10)     NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
    old_data        JSONB,
    new_data        JSONB,
    performed_by    BIGINT          REFERENCES core_users(id),
    performed_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    ip_address      INET
);

-- ============================================================
-- core_approval_requests: Maker-checker workflow
-- ============================================================
CREATE TABLE core_approval_requests (
    id              BIGSERIAL       PRIMARY KEY,
    entity_type     VARCHAR(100)    NOT NULL,
    entity_id       BIGINT          NOT NULL,
    action          VARCHAR(50)     NOT NULL,
    requested_by    BIGINT          NOT NULL REFERENCES core_users(id),
    approved_by     BIGINT          REFERENCES core_users(id),
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'approved', 'rejected')),
    remarks         TEXT,
    requested_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_notifications: Alerts to staff and clients
-- ============================================================
CREATE TABLE core_notifications (
    id              BIGSERIAL       PRIMARY KEY,
    recipient_type  VARCHAR(20)     NOT NULL CHECK (recipient_type IN ('staff', 'client')),
    recipient_id    BIGINT          NOT NULL,
    channel         VARCHAR(20)     NOT NULL CHECK (channel IN ('email', 'sms', 'in_app')),
    subject         VARCHAR(500)    NOT NULL,
    body            TEXT,
    is_read         BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_settings: System-wide config key-value store
-- ============================================================
CREATE TABLE core_settings (
    id              BIGSERIAL       PRIMARY KEY,
    key             VARCHAR(200)    UNIQUE NOT NULL,
    value           TEXT            NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V001_core_tables.sql -v ON_ERROR_STOP=1
```

Expected: All CREATE TABLE statements succeed.

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t001_core_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All core table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V001_core_tables.sql db/tests/t001_core_test.sql
git commit -m "feat: add core tables — users, roles, permissions, audit log, approvals, notifications, settings"
```

---

### Task 3: Document Management Tables (V002)

**Files:**
- Create: `db/migrations/V002_document_management.sql`
- Create: `db/tests/t002_document_management_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t002_document_management_test.sql`:

```sql
-- Test: Document Management tables exist with correct structure
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_documents')),
    'doc_documents table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_document_versions')),
    'doc_document_versions table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_document_links')),
    'doc_document_links table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_retention_policies')),
    'doc_retention_policies table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_retention_tracker')),
    'doc_retention_tracker table should exist';

  -- FK: doc_documents.uploaded_by → core_users
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'doc_documents' AND kcu.column_name = 'uploaded_by'
  )), 'doc_documents.uploaded_by should FK to core_users';

  -- Unique: (document_id, version_number) on doc_document_versions
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'doc_document_versions' AND constraint_type = 'UNIQUE'
  )), 'doc_document_versions should have a unique constraint';

  -- Unique: (document_id, linked_entity_type, linked_entity_id) on doc_document_links
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'doc_document_links' AND constraint_type = 'UNIQUE'
  )), 'doc_document_links should have a unique constraint';

  -- Unique: doc_retention_tracker.document_id
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'doc_retention_tracker' AND constraint_type = 'UNIQUE'
  )), 'doc_retention_tracker.document_id should be unique';

  RAISE NOTICE 'All document management table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t002_document_management_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL — tables don't exist yet.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V002_document_management.sql`:

```sql
-- V002: Document Management (Module 12)
-- Prefix: doc_
-- Dependencies: V001 (core_users)
-- Placed early because many modules FK to doc_documents.

BEGIN;

-- ============================================================
-- doc_documents: Document metadata registry
-- ============================================================
CREATE TABLE doc_documents (
    id              BIGSERIAL       PRIMARY KEY,
    document_code   VARCHAR(50)     UNIQUE NOT NULL,
    title           VARCHAR(500)    NOT NULL,
    document_type   VARCHAR(30)     NOT NULL
                                    CHECK (document_type IN (
                                        'agreement', 'kyc', 'correspondence',
                                        'report', 'contract_note', 'regulatory_filing'
                                    )),
    storage_path    VARCHAR(1000)   NOT NULL,
    file_name       VARCHAR(300)    NOT NULL,
    file_size       BIGINT,
    mime_type       VARCHAR(100),
    uploaded_by     BIGINT          NOT NULL REFERENCES core_users(id),
    uploaded_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- doc_document_versions: Version history per document
-- ============================================================
CREATE TABLE doc_document_versions (
    id                  BIGSERIAL       PRIMARY KEY,
    document_id         BIGINT          NOT NULL REFERENCES doc_documents(id) ON DELETE RESTRICT,
    version_number      INTEGER         NOT NULL,
    storage_path        VARCHAR(1000)   NOT NULL,
    file_size           BIGINT,
    change_description  TEXT,
    created_by          BIGINT          NOT NULL REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, version_number)
);

-- ============================================================
-- doc_document_links: Polymorphic links to entities across modules
-- ============================================================
CREATE TABLE doc_document_links (
    id                  BIGSERIAL       PRIMARY KEY,
    document_id         BIGINT          NOT NULL REFERENCES doc_documents(id) ON DELETE RESTRICT,
    linked_entity_type  VARCHAR(50)     NOT NULL,
    linked_entity_id    BIGINT          NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, linked_entity_type, linked_entity_id)
);

-- ============================================================
-- doc_retention_policies: Retention rules by document type
-- ============================================================
CREATE TABLE doc_retention_policies (
    id                  BIGSERIAL       PRIMARY KEY,
    document_type       VARCHAR(30)     UNIQUE NOT NULL,
    retention_years     INTEGER         NOT NULL DEFAULT 7,
    action_on_expiry    VARCHAR(20)     NOT NULL DEFAULT 'review'
                                        CHECK (action_on_expiry IN ('archive', 'delete', 'review')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- doc_retention_tracker: Per-document retention status
-- ============================================================
CREATE TABLE doc_retention_tracker (
    id                  BIGSERIAL       PRIMARY KEY,
    document_id         BIGINT          UNIQUE NOT NULL REFERENCES doc_documents(id) ON DELETE RESTRICT,
    retention_policy_id BIGINT          NOT NULL REFERENCES doc_retention_policies(id) ON DELETE RESTRICT,
    retention_start_date DATE           NOT NULL,
    retention_end_date  DATE            NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (status IN ('active', 'due_for_review', 'archived', 'destroyed')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V002_document_management.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t002_document_management_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All document management table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V002_document_management.sql db/tests/t002_document_management_test.sql
git commit -m "feat: add document management tables — documents, versions, links, retention"
```

---

### Task 4: General Ledger Tables (V003)

**Files:**
- Create: `db/migrations/V003_general_ledger.sql`
- Create: `db/tests/t003_general_ledger_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t003_general_ledger_test.sql`:

```sql
-- Test: General Ledger tables exist with correct structure
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_chart_of_accounts')),
    'gl_chart_of_accounts table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_fiscal_periods')),
    'gl_fiscal_periods table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_journal_entries')),
    'gl_journal_entries table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_journal_lines')),
    'gl_journal_lines table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_account_balances')),
    'gl_account_balances table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_cost_centres')),
    'gl_cost_centres table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_budget_lines')),
    'gl_budget_lines table should exist';

  -- Self-referencing FK on gl_chart_of_accounts.parent_id
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'gl_chart_of_accounts' AND kcu.column_name = 'parent_id'
  )), 'gl_chart_of_accounts.parent_id should self-reference';

  -- Unique: (fiscal_year, period_number) on gl_fiscal_periods
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'gl_fiscal_periods' AND constraint_type = 'UNIQUE'
  )), 'gl_fiscal_periods should have unique (fiscal_year, period_number)';

  -- Unique: (account_id, fiscal_period_id) on gl_account_balances
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'gl_account_balances' AND constraint_type = 'UNIQUE'
  )), 'gl_account_balances should have unique (account_id, fiscal_period_id)';

  -- Check constraint on gl_journal_lines (debit/credit)
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints cc
    JOIN information_schema.constraint_column_usage ccu ON cc.constraint_name = ccu.constraint_name
    WHERE ccu.table_name = 'gl_journal_lines' AND ccu.column_name = 'debit_amount'
  )), 'gl_journal_lines should have CHECK on debit_amount';

  RAISE NOTICE 'All general ledger table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t003_general_ledger_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V003_general_ledger.sql`:

```sql
-- V003: General Ledger (Modules 05)
-- Prefix: gl_
-- Dependencies: V001 (core_users)

BEGIN;

-- ============================================================
-- gl_chart_of_accounts: Chart of accounts tree
-- ============================================================
CREATE TABLE gl_chart_of_accounts (
    id              BIGSERIAL       PRIMARY KEY,
    account_code    VARCHAR(20)     UNIQUE NOT NULL,
    account_name    VARCHAR(200)    NOT NULL,
    account_type    VARCHAR(20)     NOT NULL
                                    CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
    parent_id       BIGINT          REFERENCES gl_chart_of_accounts(id) ON DELETE RESTRICT,
    is_header       BOOLEAN         NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- gl_fiscal_periods: Financial year and period definitions
-- ============================================================
CREATE TABLE gl_fiscal_periods (
    id              BIGSERIAL       PRIMARY KEY,
    fiscal_year     INTEGER         NOT NULL,
    period_number   INTEGER         NOT NULL,
    period_name     VARCHAR(50)     NOT NULL,
    start_date      DATE            NOT NULL,
    end_date        DATE            NOT NULL,
    status          VARCHAR(10)     NOT NULL DEFAULT 'open'
                                    CHECK (status IN ('open', 'closed', 'locked')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (fiscal_year, period_number)
);

-- ============================================================
-- gl_journal_entries: Journal entry header
-- ============================================================
CREATE TABLE gl_journal_entries (
    id                  BIGSERIAL       PRIMARY KEY,
    entry_number        VARCHAR(30)     UNIQUE NOT NULL,
    entry_date          DATE            NOT NULL,
    fiscal_period_id    BIGINT          NOT NULL REFERENCES gl_fiscal_periods(id) ON DELETE RESTRICT,
    source_module       VARCHAR(30)     CHECK (source_module IN (
                                            'custody', 'settlement', 'corporate_actions',
                                            'fund', 'billing', 'manual'
                                        )),
    source_reference_id BIGINT,
    narration           TEXT,
    status              VARCHAR(10)     NOT NULL DEFAULT 'draft'
                                        CHECK (status IN ('draft', 'posted', 'reversed')),
    posted_by           BIGINT          REFERENCES core_users(id),
    posted_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- gl_journal_lines: Debit/credit lines
-- ============================================================
CREATE TABLE gl_journal_lines (
    id                  BIGSERIAL       PRIMARY KEY,
    journal_entry_id    BIGINT          NOT NULL REFERENCES gl_journal_entries(id) ON DELETE RESTRICT,
    account_id          BIGINT          NOT NULL REFERENCES gl_chart_of_accounts(id) ON DELETE RESTRICT,
    debit_amount        NUMERIC(18,4)   NOT NULL DEFAULT 0,
    credit_amount       NUMERIC(18,4)   NOT NULL DEFAULT 0,
    narration           TEXT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_gl_journal_lines_amounts CHECK (
        debit_amount >= 0
        AND credit_amount >= 0
        AND (debit_amount = 0 OR credit_amount = 0)
    )
);

-- ============================================================
-- gl_account_balances: Materialised period-end balances
-- ============================================================
CREATE TABLE gl_account_balances (
    id                  BIGSERIAL       PRIMARY KEY,
    account_id          BIGINT          NOT NULL REFERENCES gl_chart_of_accounts(id) ON DELETE RESTRICT,
    fiscal_period_id    BIGINT          NOT NULL REFERENCES gl_fiscal_periods(id) ON DELETE RESTRICT,
    opening_balance     NUMERIC(18,4)   NOT NULL DEFAULT 0,
    total_debits        NUMERIC(18,4)   NOT NULL DEFAULT 0,
    total_credits       NUMERIC(18,4)   NOT NULL DEFAULT 0,
    closing_balance     NUMERIC(18,4)   NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (account_id, fiscal_period_id)
);

-- ============================================================
-- gl_cost_centres: Cost centre / department master
-- ============================================================
CREATE TABLE gl_cost_centres (
    id              BIGSERIAL       PRIMARY KEY,
    code            VARCHAR(20)     UNIQUE NOT NULL,
    name            VARCHAR(200)    NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- gl_budget_lines: Departmental budgets
-- ============================================================
CREATE TABLE gl_budget_lines (
    id                  BIGSERIAL       PRIMARY KEY,
    account_id          BIGINT          NOT NULL REFERENCES gl_chart_of_accounts(id) ON DELETE RESTRICT,
    fiscal_period_id    BIGINT          NOT NULL REFERENCES gl_fiscal_periods(id) ON DELETE RESTRICT,
    cost_centre_id      BIGINT          NOT NULL REFERENCES gl_cost_centres(id) ON DELETE RESTRICT,
    budgeted_amount     NUMERIC(18,4)   NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V003_general_ledger.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t003_general_ledger_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All general ledger table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V003_general_ledger.sql db/tests/t003_general_ledger_test.sql
git commit -m "feat: add general ledger tables — chart of accounts, journal entries/lines, balances, cost centres, budgets"
```

---

### Task 5: Custody & Safekeeping Tables (V004)

**Files:**
- Create: `db/migrations/V004_custody_safekeeping.sql`
- Create: `db/tests/t004_custody_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t004_custody_test.sql`:

```sql
-- Test: Custody & Safekeeping tables
DO $$
BEGIN
  -- Table existence
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_clients')),
    'cst_clients should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_client_contacts')),
    'cst_client_contacts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_client_agreements')),
    'cst_client_agreements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_custody_accounts')),
    'cst_custody_accounts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_assets')),
    'cst_assets should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_holdings')),
    'cst_holdings should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_holding_movements')),
    'cst_holding_movements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_pledges')),
    'cst_pledges should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_account_transfers')),
    'cst_account_transfers should exist';

  -- Unique: cst_custody_accounts.account_number
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'cst_custody_accounts' AND kcu.column_name = 'account_number' AND tc.constraint_type = 'UNIQUE'
  )), 'cst_custody_accounts.account_number should be unique';

  -- Unique: (custody_account_id, asset_id) on cst_holdings
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'cst_holdings' AND constraint_type = 'UNIQUE'
  )), 'cst_holdings should have unique (custody_account_id, asset_id)';

  -- Check constraint: holdings balance
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints
    WHERE constraint_name LIKE '%cst_holdings%'
  )), 'cst_holdings should have a balance CHECK constraint';

  -- FK: cst_client_agreements.document_id → doc_documents
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'cst_client_agreements' AND kcu.column_name = 'document_id'
  )), 'cst_client_agreements.document_id should FK to doc_documents';

  RAISE NOTICE 'All custody table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t004_custody_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V004_custody_safekeeping.sql`:

```sql
-- V004: Custody & Safekeeping (Module 01)
-- Prefix: cst_
-- Dependencies: V001 (core_users), V002 (doc_documents)

BEGIN;

-- ============================================================
-- cst_clients: Client master
-- ============================================================
CREATE TABLE cst_clients (
    id                  BIGSERIAL       PRIMARY KEY,
    client_code         VARCHAR(50)     UNIQUE NOT NULL,
    name                VARCHAR(300)    NOT NULL,
    client_type         VARCHAR(30)     NOT NULL
                                        CHECK (client_type IN ('institutional', 'individual', 'fund', 'foreign')),
    tax_id              VARCHAR(50),
    incorporation_date  DATE,
    status              VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (status IN ('active', 'suspended', 'closed')),
    onboarded_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_client_contacts: Contact persons per client
-- ============================================================
CREATE TABLE cst_client_contacts (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    name            VARCHAR(300)    NOT NULL,
    designation     VARCHAR(100),
    email           VARCHAR(255),
    phone           VARCHAR(50),
    is_primary      BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_client_agreements: Written agreement per client (Rule 13)
-- ============================================================
CREATE TABLE cst_client_agreements (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    agreement_type  VARCHAR(50)     NOT NULL,
    effective_date  DATE            NOT NULL,
    expiry_date     DATE,
    document_id     BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    status          VARCHAR(20)     NOT NULL
                                    CHECK (status IN ('draft', 'active', 'expired', 'terminated')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_custody_accounts: Segregated custody account per client
-- ============================================================
CREATE TABLE cst_custody_accounts (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    account_number  VARCHAR(50)     UNIQUE NOT NULL,
    account_type    VARCHAR(30)     NOT NULL
                                    CHECK (account_type IN ('custody', 'beneficial_owner')),
    cdbl_bo_id      VARCHAR(50),
    status          VARCHAR(20)     NOT NULL DEFAULT 'active'
                                    CHECK (status IN ('active', 'frozen', 'closed')),
    opened_at       TIMESTAMPTZ     NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_assets: Master list of securities/instruments
-- ============================================================
CREATE TABLE cst_assets (
    id              BIGSERIAL       PRIMARY KEY,
    isin            VARCHAR(20)     UNIQUE,
    ticker          VARCHAR(20),
    asset_name      VARCHAR(300)    NOT NULL,
    asset_type      VARCHAR(20)     NOT NULL
                                    CHECK (asset_type IN ('equity', 'bond', 'tbill', 'sukuk', 'mf_unit', 'rights')),
    issuer_name     VARCHAR(300),
    face_value      NUMERIC(18,4),
    market_id       VARCHAR(10)     CHECK (market_id IN ('DSE', 'CSE')),
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_holdings: Current position per client per asset
-- ============================================================
CREATE TABLE cst_holdings (
    id                  BIGSERIAL       PRIMARY KEY,
    custody_account_id  BIGINT          NOT NULL REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    asset_id            BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    total_quantity      NUMERIC(18,4)   NOT NULL DEFAULT 0,
    free_quantity       NUMERIC(18,4)   NOT NULL DEFAULT 0,
    pledged_quantity    NUMERIC(18,4)   NOT NULL DEFAULT 0,
    blocked_quantity    NUMERIC(18,4)   NOT NULL DEFAULT 0,
    lien_quantity       NUMERIC(18,4)   NOT NULL DEFAULT 0,
    average_cost        NUMERIC(18,4),
    as_of_date          DATE            NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (custody_account_id, asset_id),
    CONSTRAINT chk_cst_holdings_balance CHECK (
        total_quantity = free_quantity + pledged_quantity + blocked_quantity + lien_quantity
    )
);

-- ============================================================
-- cst_holding_movements: Immutable position ledger
-- ============================================================
CREATE TABLE cst_holding_movements (
    id                  BIGSERIAL       PRIMARY KEY,
    custody_account_id  BIGINT          NOT NULL REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    asset_id            BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    movement_type       VARCHAR(30)     NOT NULL
                                        CHECK (movement_type IN (
                                            'receipt', 'delivery', 'transfer_in',
                                            'transfer_out', 'pledge', 'release'
                                        )),
    quantity            NUMERIC(18,4)   NOT NULL,
    reference_type      VARCHAR(50),
    reference_id        BIGINT,
    narration           TEXT,
    movement_date       DATE            NOT NULL,
    posted_by           BIGINT          REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_pledges: Lien/pledge/lock-in lifecycle
-- ============================================================
CREATE TABLE cst_pledges (
    id                  BIGSERIAL       PRIMARY KEY,
    custody_account_id  BIGINT          NOT NULL REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    asset_id            BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    pledge_type         VARCHAR(20)     NOT NULL
                                        CHECK (pledge_type IN ('lien', 'pledge', 'lock_in')),
    quantity            NUMERIC(18,4)   NOT NULL,
    pledgee_name        VARCHAR(300),
    status              VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (status IN ('active', 'released')),
    pledged_at          TIMESTAMPTZ     NOT NULL,
    released_at         TIMESTAMPTZ,
    released_by         BIGINT          REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- cst_account_transfers: BO transfer requests
-- ============================================================
CREATE TABLE cst_account_transfers (
    id                  BIGSERIAL       PRIMARY KEY,
    from_account_id     BIGINT          NOT NULL REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    to_account_id       BIGINT          REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    asset_id            BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    quantity            NUMERIC(18,4)   NOT NULL,
    transfer_type       VARCHAR(10)     NOT NULL
                                        CHECK (transfer_type IN ('intra', 'inter')),
    status              VARCHAR(30)     NOT NULL DEFAULT 'pending_approval'
                                        CHECK (status IN ('pending_approval', 'approved', 'executed', 'rejected')),
    requested_by        BIGINT          NOT NULL REFERENCES core_users(id),
    approved_by         BIGINT          REFERENCES core_users(id),
    executed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V004_custody_safekeeping.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t004_custody_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All custody table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V004_custody_safekeeping.sql db/tests/t004_custody_test.sql
git commit -m "feat: add custody & safekeeping tables — clients, accounts, assets, holdings, movements, pledges, transfers"
```

---

### Task 6: Settlement & Clearing Tables (V005)

**Files:**
- Create: `db/migrations/V005_settlement_clearing.sql`
- Create: `db/tests/t005_settlement_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t005_settlement_test.sql`:

```sql
-- Test: Settlement & Clearing tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_brokers')),
    'stl_brokers should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_settlement_instructions')),
    'stl_settlement_instructions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_contract_notes')),
    'stl_contract_notes should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_settlement_batches')),
    'stl_settlement_batches should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_batch_items')),
    'stl_batch_items should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_failed_trades')),
    'stl_failed_trades should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_pre_settlement_checks')),
    'stl_pre_settlement_checks should exist';

  -- FK: stl_settlement_instructions.custody_account_id → cst_custody_accounts
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'stl_settlement_instructions' AND kcu.column_name = 'custody_account_id'
  )), 'stl_settlement_instructions.custody_account_id should FK to cst_custody_accounts';

  -- FK: stl_contract_notes.matched_instruction_id → stl_settlement_instructions
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'stl_contract_notes' AND kcu.column_name = 'matched_instruction_id'
  )), 'stl_contract_notes.matched_instruction_id should FK to stl_settlement_instructions';

  RAISE NOTICE 'All settlement table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t005_settlement_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V005_settlement_clearing.sql`:

```sql
-- V005: Settlement & Clearing (Module 02)
-- Prefix: stl_
-- Dependencies: V001 (core_users), V004 (cst_custody_accounts, cst_assets)

BEGIN;

-- ============================================================
-- stl_brokers: Broker master
-- ============================================================
CREATE TABLE stl_brokers (
    id              BIGSERIAL       PRIMARY KEY,
    broker_code     VARCHAR(20)     UNIQUE NOT NULL,
    name            VARCHAR(300)    NOT NULL,
    exchange        VARCHAR(10)     CHECK (exchange IN ('DSE', 'CSE')),
    contact_email   VARCHAR(255),
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- stl_settlement_instructions: Central settlement entity
-- ============================================================
CREATE TABLE stl_settlement_instructions (
    id                  BIGSERIAL       PRIMARY KEY,
    custody_account_id  BIGINT          NOT NULL REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    asset_id            BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    instruction_type    VARCHAR(10)     NOT NULL CHECK (instruction_type IN ('buy', 'sell')),
    quantity            NUMERIC(18,4)   NOT NULL,
    price               NUMERIC(18,4)   NOT NULL,
    settlement_type     VARCHAR(10)     NOT NULL CHECK (settlement_type IN ('DVP', 'RVP', 'FOP')),
    settlement_date     DATE            NOT NULL,
    broker_id           BIGINT          REFERENCES stl_brokers(id) ON DELETE RESTRICT,
    status              VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                        CHECK (status IN ('draft', 'validated', 'matched', 'settled', 'failed', 'cancelled')),
    created_by          BIGINT          NOT NULL REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- stl_contract_notes: Broker contract notes for matching
-- ============================================================
CREATE TABLE stl_contract_notes (
    id                      BIGSERIAL       PRIMARY KEY,
    broker_id               BIGINT          NOT NULL REFERENCES stl_brokers(id) ON DELETE RESTRICT,
    contract_note_number    VARCHAR(50)     NOT NULL,
    trade_date              DATE            NOT NULL,
    settlement_date         DATE            NOT NULL,
    asset_id                BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    quantity                NUMERIC(18,4)   NOT NULL,
    price                   NUMERIC(18,4)   NOT NULL,
    total_amount            NUMERIC(18,4)   NOT NULL,
    matched_instruction_id  BIGINT          REFERENCES stl_settlement_instructions(id) ON DELETE RESTRICT,
    status                  VARCHAR(20)     NOT NULL DEFAULT 'unmatched'
                                            CHECK (status IN ('unmatched', 'matched', 'disputed')),
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- stl_settlement_batches: Daily settlement cycle batch
-- ============================================================
CREATE TABLE stl_settlement_batches (
    id              BIGSERIAL       PRIMARY KEY,
    settlement_date DATE            NOT NULL,
    exchange        VARCHAR(10)     NOT NULL CHECK (exchange IN ('DSE', 'CSE')),
    cycle_type      VARCHAR(5)      NOT NULL CHECK (cycle_type IN ('T2', 'T1')),
    status          VARCHAR(20)     NOT NULL DEFAULT 'open'
                                    CHECK (status IN ('open', 'processing', 'settled', 'closed')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- stl_batch_items: Instructions in a batch
-- ============================================================
CREATE TABLE stl_batch_items (
    id              BIGSERIAL       PRIMARY KEY,
    batch_id        BIGINT          NOT NULL REFERENCES stl_settlement_batches(id) ON DELETE RESTRICT,
    instruction_id  BIGINT          NOT NULL REFERENCES stl_settlement_instructions(id) ON DELETE RESTRICT,
    cash_amount     NUMERIC(18,4)   NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'settled', 'failed')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- stl_failed_trades: Unsettled/failed trade tracking
-- ============================================================
CREATE TABLE stl_failed_trades (
    id                  BIGSERIAL       PRIMARY KEY,
    instruction_id      BIGINT          NOT NULL REFERENCES stl_settlement_instructions(id) ON DELETE RESTRICT,
    failure_reason      TEXT            NOT NULL,
    aged_days           INTEGER         NOT NULL DEFAULT 0,
    follow_up_status    VARCHAR(20)     NOT NULL DEFAULT 'open'
                                        CHECK (follow_up_status IN ('open', 'escalated', 'resolved')),
    resolved_at         TIMESTAMPTZ,
    resolved_by         BIGINT          REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- stl_pre_settlement_checks: Validation log
-- ============================================================
CREATE TABLE stl_pre_settlement_checks (
    id              BIGSERIAL       PRIMARY KEY,
    instruction_id  BIGINT          NOT NULL REFERENCES stl_settlement_instructions(id) ON DELETE RESTRICT,
    check_type      VARCHAR(20)     NOT NULL CHECK (check_type IN ('position', 'limit', 'funds')),
    result          VARCHAR(10)     NOT NULL CHECK (result IN ('pass', 'fail')),
    details         TEXT,
    checked_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V005_settlement_clearing.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t005_settlement_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All settlement table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V005_settlement_clearing.sql db/tests/t005_settlement_test.sql
git commit -m "feat: add settlement & clearing tables — brokers, instructions, contract notes, batches, failed trades"
```

---

### Task 7: Corporate Actions Tables (V006)

**Files:**
- Create: `db/migrations/V006_corporate_actions.sql`
- Create: `db/tests/t006_corporate_actions_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t006_corporate_actions_test.sql`:

```sql
-- Test: Corporate Actions tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_events')),
    'ca_events should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_event_details')),
    'ca_event_details should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_entitlements')),
    'ca_entitlements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_rights_elections')),
    'ca_rights_elections should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_income_distributions')),
    'ca_income_distributions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_tax_deductions')),
    'ca_tax_deductions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_event_diary')),
    'ca_event_diary should exist';

  -- Unique: (event_id, param_key) on ca_event_details
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ca_event_details' AND constraint_type = 'UNIQUE'
  )), 'ca_event_details should have unique (event_id, param_key)';

  -- Unique: (event_id, custody_account_id) on ca_entitlements
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ca_entitlements' AND constraint_type = 'UNIQUE'
  )), 'ca_entitlements should have unique (event_id, custody_account_id)';

  -- FK: ca_income_distributions.journal_entry_id → gl_journal_entries
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'ca_income_distributions' AND kcu.column_name = 'journal_entry_id'
  )), 'ca_income_distributions.journal_entry_id should FK to gl_journal_entries';

  RAISE NOTICE 'All corporate actions table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t006_corporate_actions_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V006_corporate_actions.sql`:

```sql
-- V006: Corporate Actions & Income (Module 03)
-- Prefix: ca_
-- Dependencies: V001 (core_users), V003 (gl_journal_entries), V004 (cst_assets, cst_custody_accounts)

BEGIN;

-- ============================================================
-- ca_events: Corporate action event
-- ============================================================
CREATE TABLE ca_events (
    id                  BIGSERIAL       PRIMARY KEY,
    asset_id            BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    event_type          VARCHAR(20)     NOT NULL
                                        CHECK (event_type IN (
                                            'cash_dividend', 'stock_dividend', 'bonus',
                                            'rights', 'split', 'interest', 'merger'
                                        )),
    announcement_date   DATE,
    record_date         DATE            NOT NULL,
    ex_date             DATE,
    payment_date        DATE,
    status              VARCHAR(20)     NOT NULL DEFAULT 'announced'
                                        CHECK (status IN ('announced', 'confirmed', 'processing', 'completed', 'cancelled')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ca_event_details: Event-specific parameters (key-value)
-- ============================================================
CREATE TABLE ca_event_details (
    id              BIGSERIAL       PRIMARY KEY,
    event_id        BIGINT          NOT NULL REFERENCES ca_events(id) ON DELETE RESTRICT,
    param_key       VARCHAR(50)     NOT NULL,
    param_value     VARCHAR(100)    NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (event_id, param_key)
);

-- ============================================================
-- ca_entitlements: Per-client calculated entitlement
-- ============================================================
CREATE TABLE ca_entitlements (
    id                              BIGSERIAL       PRIMARY KEY,
    event_id                        BIGINT          NOT NULL REFERENCES ca_events(id) ON DELETE RESTRICT,
    custody_account_id              BIGINT          NOT NULL REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT,
    holding_quantity_on_record_date NUMERIC(18,4)   NOT NULL,
    entitled_quantity               NUMERIC(18,4),
    entitled_amount                 NUMERIC(18,4),
    tax_amount                      NUMERIC(18,4)   DEFAULT 0,
    net_amount                      NUMERIC(18,4),
    status                          VARCHAR(20)     NOT NULL DEFAULT 'calculated'
                                                    CHECK (status IN ('calculated', 'approved', 'paid', 'credited')),
    created_at                      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at                      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (event_id, custody_account_id)
);

-- ============================================================
-- ca_rights_elections: Client instruction for voluntary actions
-- ============================================================
CREATE TABLE ca_rights_elections (
    id                  BIGSERIAL       PRIMARY KEY,
    entitlement_id      BIGINT          NOT NULL REFERENCES ca_entitlements(id) ON DELETE RESTRICT,
    election_type       VARCHAR(20)     NOT NULL
                                        CHECK (election_type IN ('subscribe', 'renounce', 'partial')),
    elected_quantity    NUMERIC(18,4)   NOT NULL,
    subscription_amount NUMERIC(18,4),
    status              VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                        CHECK (status IN ('pending', 'submitted', 'allotted', 'lapsed')),
    instructed_by       BIGINT          REFERENCES core_users(id),
    instructed_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ca_income_distributions: Actual pass-through of income
-- ============================================================
CREATE TABLE ca_income_distributions (
    id                  BIGSERIAL       PRIMARY KEY,
    entitlement_id      BIGINT          NOT NULL REFERENCES ca_entitlements(id) ON DELETE RESTRICT,
    distribution_type   VARCHAR(20)     NOT NULL
                                        CHECK (distribution_type IN ('dividend', 'interest', 'bonus_shares', 'rights_shares')),
    amount              NUMERIC(18,4),
    shares_credited     NUMERIC(18,4),
    distributed_at      TIMESTAMPTZ     NOT NULL,
    journal_entry_id    BIGINT          REFERENCES gl_journal_entries(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ca_tax_deductions: Per-client tax withholding
-- ============================================================
CREATE TABLE ca_tax_deductions (
    id              BIGSERIAL       PRIMARY KEY,
    entitlement_id  BIGINT          NOT NULL REFERENCES ca_entitlements(id) ON DELETE RESTRICT,
    tax_type        VARCHAR(20)     NOT NULL
                                    CHECK (tax_type IN ('withholding', 'capital_gains')),
    gross_amount    NUMERIC(18,4)   NOT NULL,
    tax_rate        NUMERIC(8,4)    NOT NULL,
    tax_amount      NUMERIC(18,4)   NOT NULL,
    net_amount      NUMERIC(18,4)   NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ca_event_diary: Calendar of upcoming events and alerts
-- ============================================================
CREATE TABLE ca_event_diary (
    id              BIGSERIAL       PRIMARY KEY,
    event_id        BIGINT          NOT NULL REFERENCES ca_events(id) ON DELETE RESTRICT,
    diary_date      DATE            NOT NULL,
    diary_type      VARCHAR(20)     NOT NULL
                                    CHECK (diary_type IN ('record_date', 'ex_date', 'payment_date', 'deadline')),
    alert_sent      BOOLEAN         NOT NULL DEFAULT FALSE,
    alert_sent_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V006_corporate_actions.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t006_corporate_actions_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All corporate actions table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V006_corporate_actions.sql db/tests/t006_corporate_actions_test.sql
git commit -m "feat: add corporate actions tables — events, entitlements, rights elections, income distributions, tax"
```

---

### Task 8: Fund Custody Tables (V007)

**Files:**
- Create: `db/migrations/V007_fund_custody.sql`
- Create: `db/tests/t007_fund_custody_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t007_fund_custody_test.sql`:

```sql
-- Test: Fund Custody tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_amcs')),
    'fund_amcs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_trustees')),
    'fund_trustees should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_funds')),
    'fund_funds should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_bank_accounts')),
    'fund_bank_accounts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_cash_transactions')),
    'fund_cash_transactions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_nav_calculations')),
    'fund_nav_calculations should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_nav_line_items')),
    'fund_nav_line_items should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_unit_holders')),
    'fund_unit_holders should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_unit_transactions')),
    'fund_unit_transactions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_investment_limits')),
    'fund_investment_limits should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_limit_breaches')),
    'fund_limit_breaches should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_expenses')),
    'fund_expenses should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_distributions')),
    'fund_distributions should exist';

  -- Unique: fund_funds.fund_code
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'fund_funds' AND kcu.column_name = 'fund_code' AND tc.constraint_type = 'UNIQUE'
  )), 'fund_funds.fund_code should be unique';

  -- Unique: (fund_id, nav_date) on fund_nav_calculations
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'fund_nav_calculations' AND constraint_type = 'UNIQUE'
  )), 'fund_nav_calculations should have unique (fund_id, nav_date)';

  -- FK: fund_expenses.journal_entry_id → gl_journal_entries
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'fund_expenses' AND kcu.column_name = 'journal_entry_id'
  )), 'fund_expenses.journal_entry_id should FK to gl_journal_entries';

  RAISE NOTICE 'All fund custody table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t007_fund_custody_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V007_fund_custody.sql`:

```sql
-- V007: Fund Custody & Cash Control (Module 04)
-- Prefix: fund_
-- Dependencies: V001 (core_users), V003 (gl_journal_entries)

BEGIN;

-- ============================================================
-- fund_amcs: Asset management company master
-- ============================================================
CREATE TABLE fund_amcs (
    id              BIGSERIAL       PRIMARY KEY,
    name            VARCHAR(300)    NOT NULL,
    licence_number  VARCHAR(50),
    contact_email   VARCHAR(255),
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_trustees: Trustee entity master
-- ============================================================
CREATE TABLE fund_trustees (
    id              BIGSERIAL       PRIMARY KEY,
    name            VARCHAR(300)    NOT NULL,
    licence_number  VARCHAR(50),
    contact_email   VARCHAR(255),
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_funds: Mutual fund / collective scheme master
-- ============================================================
CREATE TABLE fund_funds (
    id              BIGSERIAL       PRIMARY KEY,
    fund_name       VARCHAR(300)    NOT NULL,
    fund_code       VARCHAR(50)     UNIQUE NOT NULL,
    fund_type       VARCHAR(20)     NOT NULL
                                    CHECK (fund_type IN ('open_end', 'closed_end', 'etf')),
    amc_id          BIGINT          NOT NULL REFERENCES fund_amcs(id) ON DELETE RESTRICT,
    trustee_id      BIGINT          NOT NULL REFERENCES fund_trustees(id) ON DELETE RESTRICT,
    inception_date  DATE,
    status          VARCHAR(20)     NOT NULL DEFAULT 'active'
                                    CHECK (status IN ('active', 'suspended', 'wound_up')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_bank_accounts: Custodian-controlled fund bank accounts
-- ============================================================
CREATE TABLE fund_bank_accounts (
    id              BIGSERIAL       PRIMARY KEY,
    fund_id         BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    bank_name       VARCHAR(300)    NOT NULL,
    account_number  VARCHAR(50)     NOT NULL,
    account_type    VARCHAR(20)     NOT NULL
                                    CHECK (account_type IN ('settlement', 'income', 'subscription')),
    status          VARCHAR(20)     NOT NULL DEFAULT 'active'
                                    CHECK (status IN ('active', 'frozen', 'closed')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_cash_transactions: Cash movements in/out of fund accounts
-- ============================================================
CREATE TABLE fund_cash_transactions (
    id                      BIGSERIAL       PRIMARY KEY,
    fund_bank_account_id    BIGINT          NOT NULL REFERENCES fund_bank_accounts(id) ON DELETE RESTRICT,
    transaction_type        VARCHAR(30)     NOT NULL
                                            CHECK (transaction_type IN (
                                                'subscription_inflow', 'redemption_outflow',
                                                'trade_settlement', 'dividend_received',
                                                'expense_payment', 'fee_deduction'
                                            )),
    amount                  NUMERIC(18,4)   NOT NULL,
    counterparty            VARCHAR(300),
    reference               VARCHAR(100),
    transaction_date        DATE            NOT NULL,
    status                  VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                            CHECK (status IN ('pending', 'approved', 'executed')),
    approved_by             BIGINT          REFERENCES core_users(id),
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_nav_calculations: Daily/periodic NAV computation
-- ============================================================
CREATE TABLE fund_nav_calculations (
    id                  BIGSERIAL       PRIMARY KEY,
    fund_id             BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    nav_date            DATE            NOT NULL,
    total_assets        NUMERIC(18,4)   NOT NULL,
    total_liabilities   NUMERIC(18,4)   NOT NULL,
    net_assets          NUMERIC(18,4)   NOT NULL,
    units_outstanding   NUMERIC(18,4)   NOT NULL,
    nav_per_unit        NUMERIC(18,6)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                        CHECK (status IN ('draft', 'approved', 'published')),
    calculated_by       BIGINT          REFERENCES core_users(id),
    approved_by         BIGINT          REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (fund_id, nav_date)
);

-- ============================================================
-- fund_nav_line_items: Breakdown of NAV components
-- ============================================================
CREATE TABLE fund_nav_line_items (
    id                  BIGSERIAL       PRIMARY KEY,
    nav_calculation_id  BIGINT          NOT NULL REFERENCES fund_nav_calculations(id) ON DELETE RESTRICT,
    line_type           VARCHAR(30)     NOT NULL
                                        CHECK (line_type IN (
                                            'holding_valuation', 'accrued_income', 'receivable',
                                            'payable', 'expense_provision', 'management_fee'
                                        )),
    description         TEXT,
    amount              NUMERIC(18,4)   NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_unit_holders: Unit-holder register
-- ============================================================
CREATE TABLE fund_unit_holders (
    id              BIGSERIAL       PRIMARY KEY,
    fund_id         BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    holder_name     VARCHAR(300)    NOT NULL,
    holder_type     VARCHAR(20)     NOT NULL
                                    CHECK (holder_type IN ('individual', 'institutional')),
    tax_id          VARCHAR(50),
    units_held      NUMERIC(18,4)   NOT NULL DEFAULT 0,
    status          VARCHAR(20)     NOT NULL DEFAULT 'active'
                                    CHECK (status IN ('active', 'redeemed')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_unit_transactions: Subscriptions and redemptions
-- ============================================================
CREATE TABLE fund_unit_transactions (
    id                  BIGSERIAL       PRIMARY KEY,
    fund_id             BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    unit_holder_id      BIGINT          NOT NULL REFERENCES fund_unit_holders(id) ON DELETE RESTRICT,
    transaction_type    VARCHAR(20)     NOT NULL
                                        CHECK (transaction_type IN ('subscription', 'redemption', 'switch')),
    units               NUMERIC(18,4)   NOT NULL,
    price_per_unit      NUMERIC(18,6)   NOT NULL,
    amount              NUMERIC(18,4)   NOT NULL,
    transaction_date    DATE            NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                        CHECK (status IN ('pending', 'approved', 'executed')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_investment_limits: Mandate/concentration limits
-- ============================================================
CREATE TABLE fund_investment_limits (
    id              BIGSERIAL       PRIMARY KEY,
    fund_id         BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    limit_type      VARCHAR(30)     NOT NULL
                                    CHECK (limit_type IN ('single_issuer', 'sector', 'asset_class', 'instrument_type')),
    limit_target    VARCHAR(100)    NOT NULL,
    max_percentage  NUMERIC(8,4),
    max_amount      NUMERIC(18,4),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_limit_breaches: Automated limit-check results
-- ============================================================
CREATE TABLE fund_limit_breaches (
    id                  BIGSERIAL       PRIMARY KEY,
    fund_id             BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    limit_id            BIGINT          NOT NULL REFERENCES fund_investment_limits(id) ON DELETE RESTRICT,
    breach_date         DATE            NOT NULL,
    current_exposure    NUMERIC(18,4)   NOT NULL,
    limit_value         NUMERIC(18,4)   NOT NULL,
    breach_percentage   NUMERIC(8,4)    NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'open'
                                        CHECK (status IN ('open', 'acknowledged', 'resolved')),
    resolved_by         BIGINT          REFERENCES core_users(id),
    resolved_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_expenses: Fund-level fee and expense tracking
-- ============================================================
CREATE TABLE fund_expenses (
    id                  BIGSERIAL       PRIMARY KEY,
    fund_id             BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    expense_type        VARCHAR(20)     NOT NULL
                                        CHECK (expense_type IN (
                                            'management_fee', 'custodian_fee', 'audit_fee',
                                            'trustee_fee', 'other'
                                        )),
    amount              NUMERIC(18,4)   NOT NULL,
    period_from         DATE            NOT NULL,
    period_to           DATE            NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'accrued'
                                        CHECK (status IN ('accrued', 'paid')),
    journal_entry_id    BIGINT          REFERENCES gl_journal_entries(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- fund_distributions: Dividend/redemption pay-outs
-- ============================================================
CREATE TABLE fund_distributions (
    id                  BIGSERIAL       PRIMARY KEY,
    fund_id             BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    distribution_type   VARCHAR(20)     NOT NULL
                                        CHECK (distribution_type IN ('dividend', 'redemption')),
    record_date         DATE            NOT NULL,
    payment_date        DATE,
    amount_per_unit     NUMERIC(18,6)   NOT NULL,
    total_amount        NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'declared'
                                        CHECK (status IN ('declared', 'approved', 'paid')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V007_fund_custody.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t007_fund_custody_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All fund custody table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V007_fund_custody.sql db/tests/t007_fund_custody_test.sql
git commit -m "feat: add fund custody tables — funds, AMCs, trustees, bank accounts, NAV, unit holders, limits, expenses"
```

---

### Task 9: Billing & Fees Tables (V008)

**Files:**
- Create: `db/migrations/V008_billing_fees.sql`
- Create: `db/tests/t008_billing_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t008_billing_test.sql`:

```sql
-- Test: Billing & Fees tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_fee_schedules')),
    'bil_fee_schedules should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_fee_tiers')),
    'bil_fee_tiers should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_client_fee_assignments')),
    'bil_client_fee_assignments should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_invoices')),
    'bil_invoices should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_invoice_lines')),
    'bil_invoice_lines should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_payments')),
    'bil_payments should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_accruals')),
    'bil_accruals should exist';

  -- FK: bil_invoices.client_id → cst_clients
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'bil_invoices' AND kcu.column_name = 'client_id'
  )), 'bil_invoices.client_id should FK to cst_clients';

  -- FK: bil_accruals.journal_entry_id → gl_journal_entries
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'bil_accruals' AND kcu.column_name = 'journal_entry_id'
  )), 'bil_accruals.journal_entry_id should FK to gl_journal_entries';

  -- Unique: bil_invoices.invoice_number
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'bil_invoices' AND kcu.column_name = 'invoice_number' AND tc.constraint_type = 'UNIQUE'
  )), 'bil_invoices.invoice_number should be unique';

  RAISE NOTICE 'All billing table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t008_billing_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V008_billing_fees.sql`:

```sql
-- V008: Billing & Fees (Module 06)
-- Prefix: bil_
-- Dependencies: V001 (core_users), V003 (gl_journal_entries), V004 (cst_clients)

BEGIN;

-- ============================================================
-- bil_fee_schedules: Fee structure templates
-- ============================================================
CREATE TABLE bil_fee_schedules (
    id                  BIGSERIAL       PRIMARY KEY,
    schedule_name       VARCHAR(200)    NOT NULL,
    fee_type            VARCHAR(30)     NOT NULL
                                        CHECK (fee_type IN ('custody', 'safekeeping', 'transaction', 'account_maintenance')),
    calculation_method  VARCHAR(20)     NOT NULL
                                        CHECK (calculation_method IN ('flat', 'percentage', 'tiered')),
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_fee_tiers: Tier breakpoints for tiered fees
-- ============================================================
CREATE TABLE bil_fee_tiers (
    id              BIGSERIAL       PRIMARY KEY,
    fee_schedule_id BIGINT          NOT NULL REFERENCES bil_fee_schedules(id) ON DELETE RESTRICT,
    tier_from       NUMERIC(18,4)   NOT NULL,
    tier_to         NUMERIC(18,4),
    rate            NUMERIC(8,6),
    flat_amount     NUMERIC(18,4),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_client_fee_assignments: Fee schedule per client
-- ============================================================
CREATE TABLE bil_client_fee_assignments (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    fee_schedule_id BIGINT          NOT NULL REFERENCES bil_fee_schedules(id) ON DELETE RESTRICT,
    effective_from  DATE            NOT NULL,
    effective_to    DATE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_invoices: Generated invoices
-- ============================================================
CREATE TABLE bil_invoices (
    id                  BIGSERIAL       PRIMARY KEY,
    client_id           BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    invoice_number      VARCHAR(30)     UNIQUE NOT NULL,
    billing_period_from DATE            NOT NULL,
    billing_period_to   DATE            NOT NULL,
    subtotal            NUMERIC(18,4)   NOT NULL,
    tax_amount          NUMERIC(18,4)   NOT NULL DEFAULT 0,
    total_amount        NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                        CHECK (status IN ('draft', 'issued', 'paid', 'overdue', 'cancelled')),
    issued_at           TIMESTAMPTZ,
    due_date            DATE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_invoice_lines: Invoice line items
-- ============================================================
CREATE TABLE bil_invoice_lines (
    id              BIGSERIAL       PRIMARY KEY,
    invoice_id      BIGINT          NOT NULL REFERENCES bil_invoices(id) ON DELETE RESTRICT,
    fee_type        VARCHAR(30)     NOT NULL,
    description     TEXT,
    quantity        NUMERIC(18,4)   NOT NULL DEFAULT 1,
    unit_price      NUMERIC(18,4)   NOT NULL,
    line_amount     NUMERIC(18,4)   NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_payments: Payment receipts against invoices
-- ============================================================
CREATE TABLE bil_payments (
    id              BIGSERIAL       PRIMARY KEY,
    invoice_id      BIGINT          NOT NULL REFERENCES bil_invoices(id) ON DELETE RESTRICT,
    payment_date    DATE            NOT NULL,
    amount          NUMERIC(18,4)   NOT NULL,
    payment_method  VARCHAR(20)     NOT NULL
                                    CHECK (payment_method IN ('bank_transfer', 'cheque', 'adjustment')),
    reference_number VARCHAR(100),
    received_by     BIGINT          REFERENCES core_users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_accruals: Fee accruals not yet invoiced
-- ============================================================
CREATE TABLE bil_accruals (
    id                  BIGSERIAL       PRIMARY KEY,
    client_id           BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    fee_schedule_id     BIGINT          NOT NULL REFERENCES bil_fee_schedules(id) ON DELETE RESTRICT,
    accrual_period_from DATE            NOT NULL,
    accrual_period_to   DATE            NOT NULL,
    accrued_amount      NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'accrued'
                                        CHECK (status IN ('accrued', 'invoiced', 'reversed')),
    journal_entry_id    BIGINT          REFERENCES gl_journal_entries(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V008_billing_fees.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t008_billing_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All billing table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V008_billing_fees.sql db/tests/t008_billing_test.sql
git commit -m "feat: add billing & fees tables — fee schedules, tiers, assignments, invoices, payments, accruals"
```

---

### Task 10: Reconciliation Engine Tables (V009)

**Files:**
- Create: `db/migrations/V009_reconciliation.sql`
- Create: `db/tests/t009_reconciliation_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t009_reconciliation_test.sql`:

```sql
-- Test: Reconciliation Engine tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_matching_rules')),
    'rec_matching_rules should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_reconciliation_runs')),
    'rec_reconciliation_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_external_statements')),
    'rec_external_statements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_external_statement_lines')),
    'rec_external_statement_lines should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_match_results')),
    'rec_match_results should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_breaks')),
    'rec_breaks should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_break_comments')),
    'rec_break_comments should exist';

  -- JSONB columns
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'rec_matching_rules' AND column_name = 'match_fields'),
    'rec_matching_rules.match_fields should be JSONB';
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'rec_external_statement_lines' AND column_name = 'line_data'),
    'rec_external_statement_lines.line_data should be JSONB';

  RAISE NOTICE 'All reconciliation table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t009_reconciliation_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V009_reconciliation.sql`:

```sql
-- V009: Reconciliation Engine (Module 07)
-- Prefix: rec_
-- Dependencies: V001 (core_users)

BEGIN;

-- ============================================================
-- rec_matching_rules: Configurable auto-matching rules
-- ============================================================
CREATE TABLE rec_matching_rules (
    id                  BIGSERIAL       PRIMARY KEY,
    recon_type          VARCHAR(20)     NOT NULL
                                        CHECK (recon_type IN ('securities', 'cash', 'trade')),
    rule_name           VARCHAR(200)    NOT NULL,
    match_fields        JSONB           NOT NULL,
    tolerance_amount    NUMERIC(18,4)   DEFAULT 0,
    tolerance_quantity  NUMERIC(18,4)   DEFAULT 0,
    priority            INTEGER         NOT NULL DEFAULT 0,
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- rec_reconciliation_runs: A reconciliation execution
-- ============================================================
CREATE TABLE rec_reconciliation_runs (
    id              BIGSERIAL       PRIMARY KEY,
    recon_type      VARCHAR(20)     NOT NULL
                                    CHECK (recon_type IN ('securities', 'cash', 'trade')),
    recon_date      DATE            NOT NULL,
    status          VARCHAR(30)     NOT NULL DEFAULT 'running'
                                    CHECK (status IN ('running', 'completed', 'completed_with_breaks')),
    started_by      BIGINT          NOT NULL REFERENCES core_users(id),
    started_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    completed_at    TIMESTAMPTZ
);

-- ============================================================
-- rec_external_statements: Imported depository/broker/bank files
-- ============================================================
CREATE TABLE rec_external_statements (
    id              BIGSERIAL       PRIMARY KEY,
    source_type     VARCHAR(10)     NOT NULL
                                    CHECK (source_type IN ('cdbl', 'broker', 'bank')),
    source_name     VARCHAR(200)    NOT NULL,
    file_name       VARCHAR(300)    NOT NULL,
    statement_date  DATE            NOT NULL,
    imported_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    imported_by     BIGINT          NOT NULL REFERENCES core_users(id),
    record_count    INTEGER         NOT NULL DEFAULT 0
);

-- ============================================================
-- rec_external_statement_lines: Parsed rows (JSONB for varying formats)
-- ============================================================
CREATE TABLE rec_external_statement_lines (
    id                  BIGSERIAL       PRIMARY KEY,
    statement_id        BIGINT          NOT NULL REFERENCES rec_external_statements(id) ON DELETE RESTRICT,
    line_data           JSONB           NOT NULL,
    account_reference   VARCHAR(100),
    asset_reference     VARCHAR(100),
    quantity            NUMERIC(18,4),
    amount              NUMERIC(18,4),
    match_status        VARCHAR(20)     NOT NULL DEFAULT 'unmatched'
                                        CHECK (match_status IN ('unmatched', 'matched', 'disputed')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- rec_match_results: Matched pairs from a recon run
-- ============================================================
CREATE TABLE rec_match_results (
    id                      BIGSERIAL       PRIMARY KEY,
    recon_run_id            BIGINT          NOT NULL REFERENCES rec_reconciliation_runs(id) ON DELETE RESTRICT,
    internal_entity_type    VARCHAR(30)     NOT NULL,
    internal_entity_id      BIGINT          NOT NULL,
    external_line_id        BIGINT          NOT NULL REFERENCES rec_external_statement_lines(id) ON DELETE RESTRICT,
    match_rule_id           BIGINT          REFERENCES rec_matching_rules(id) ON DELETE RESTRICT,
    match_confidence        VARCHAR(10)     NOT NULL
                                            CHECK (match_confidence IN ('auto', 'manual')),
    matched_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- rec_breaks: Unmatched / disputed items
-- ============================================================
CREATE TABLE rec_breaks (
    id                      BIGSERIAL       PRIMARY KEY,
    recon_run_id            BIGINT          NOT NULL REFERENCES rec_reconciliation_runs(id) ON DELETE RESTRICT,
    break_type              VARCHAR(30)     NOT NULL
                                            CHECK (break_type IN (
                                                'quantity_mismatch', 'missing_internal',
                                                'missing_external', 'amount_mismatch'
                                            )),
    internal_entity_type    VARCHAR(30),
    internal_entity_id      BIGINT,
    external_line_id        BIGINT          REFERENCES rec_external_statement_lines(id) ON DELETE RESTRICT,
    difference_quantity     NUMERIC(18,4),
    difference_amount       NUMERIC(18,4),
    root_cause_tag          VARCHAR(100),
    status                  VARCHAR(20)     NOT NULL DEFAULT 'open'
                                            CHECK (status IN ('open', 'investigating', 'escalated', 'resolved')),
    assigned_to             BIGINT          REFERENCES core_users(id),
    resolved_by             BIGINT          REFERENCES core_users(id),
    resolved_at             TIMESTAMPTZ,
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- rec_break_comments: Investigation trail on breaks
-- ============================================================
CREATE TABLE rec_break_comments (
    id              BIGSERIAL       PRIMARY KEY,
    break_id        BIGINT          NOT NULL REFERENCES rec_breaks(id) ON DELETE RESTRICT,
    comment         TEXT            NOT NULL,
    commented_by    BIGINT          NOT NULL REFERENCES core_users(id),
    commented_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V009_reconciliation.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t009_reconciliation_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All reconciliation table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V009_reconciliation.sql db/tests/t009_reconciliation_test.sql
git commit -m "feat: add reconciliation engine tables — matching rules, runs, external statements, match results, breaks"
```

---

### Task 11: Regulatory Reporting Tables (V010)

**Files:**
- Create: `db/migrations/V010_regulatory_reporting.sql`
- Create: `db/tests/t010_regulatory_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t010_regulatory_test.sql`:

```sql
-- Test: Regulatory Reporting tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_report_templates')),
    'reg_report_templates should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_filing_calendar')),
    'reg_filing_calendar should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_report_runs')),
    'reg_report_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_report_validation_errors')),
    'reg_report_validation_errors should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_submissions')),
    'reg_submissions should exist';

  -- JSONB: reg_report_templates.template_config
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'reg_report_templates' AND column_name = 'template_config'),
    'reg_report_templates.template_config should be JSONB';

  -- FK: reg_submissions.document_id → doc_documents
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'reg_submissions' AND kcu.column_name = 'document_id'
  )), 'reg_submissions.document_id should FK to doc_documents';

  RAISE NOTICE 'All regulatory reporting table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t010_regulatory_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V010_regulatory_reporting.sql`:

```sql
-- V010: Regulatory Reporting (Module 08)
-- Prefix: reg_
-- Dependencies: V001 (core_users), V002 (doc_documents), V004 (cst_clients)

BEGIN;

-- ============================================================
-- reg_report_templates: Report format definitions
-- ============================================================
CREATE TABLE reg_report_templates (
    id              BIGSERIAL       PRIMARY KEY,
    template_code   VARCHAR(50)     UNIQUE NOT NULL,
    template_name   VARCHAR(200)    NOT NULL,
    report_type     VARCHAR(30)     NOT NULL
                                    CHECK (report_type IN (
                                        'rule_15_monthly', 'holdings', 'transactions',
                                        'fx_repatriation', 'ad_hoc', 'board_mis'
                                    )),
    regulator       VARCHAR(20)     NOT NULL
                                    CHECK (regulator IN ('bsec', 'bangladesh_bank', 'internal')),
    output_format   VARCHAR(10)     NOT NULL
                                    CHECK (output_format IN ('pdf', 'xlsx', 'csv', 'xml')),
    template_config JSONB,
    version         INTEGER         NOT NULL DEFAULT 1,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- reg_filing_calendar: Scheduled filing deadlines
-- ============================================================
CREATE TABLE reg_filing_calendar (
    id                  BIGSERIAL       PRIMARY KEY,
    template_id         BIGINT          NOT NULL REFERENCES reg_report_templates(id) ON DELETE RESTRICT,
    filing_period_label VARCHAR(50)     NOT NULL,
    period_from         DATE            NOT NULL,
    period_to           DATE            NOT NULL,
    due_date            DATE            NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'upcoming'
                                        CHECK (status IN ('upcoming', 'in_progress', 'submitted', 'overdue')),
    reminder_sent_at    TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- reg_report_runs: Generated report instance
-- ============================================================
CREATE TABLE reg_report_runs (
    id                  BIGSERIAL       PRIMARY KEY,
    template_id         BIGINT          NOT NULL REFERENCES reg_report_templates(id) ON DELETE RESTRICT,
    filing_calendar_id  BIGINT          REFERENCES reg_filing_calendar(id) ON DELETE RESTRICT,
    client_id           BIGINT          REFERENCES cst_clients(id) ON DELETE RESTRICT,
    report_period_from  DATE            NOT NULL,
    report_period_to    DATE            NOT NULL,
    generated_by        BIGINT          NOT NULL REFERENCES core_users(id),
    generated_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    status              VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                        CHECK (status IN ('draft', 'validated', 'submitted', 'rejected')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- reg_report_validation_errors: Pre-submission validation
-- ============================================================
CREATE TABLE reg_report_validation_errors (
    id              BIGSERIAL       PRIMARY KEY,
    report_run_id   BIGINT          NOT NULL REFERENCES reg_report_runs(id) ON DELETE RESTRICT,
    error_type      VARCHAR(30)     NOT NULL
                                    CHECK (error_type IN ('missing_data', 'mismatch', 'threshold_breach')),
    field_name      VARCHAR(100),
    description     TEXT            NOT NULL,
    severity        VARCHAR(10)     NOT NULL CHECK (severity IN ('warning', 'error')),
    resolved        BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- reg_submissions: Actual filing record
-- ============================================================
CREATE TABLE reg_submissions (
    id                          BIGSERIAL       PRIMARY KEY,
    report_run_id               BIGINT          NOT NULL REFERENCES reg_report_runs(id) ON DELETE RESTRICT,
    submitted_to                VARCHAR(20)     NOT NULL
                                                CHECK (submitted_to IN ('bsec', 'bangladesh_bank')),
    submission_method           VARCHAR(20)     NOT NULL
                                                CHECK (submission_method IN ('portal', 'email', 'physical')),
    submission_reference        VARCHAR(100),
    submitted_by                BIGINT          NOT NULL REFERENCES core_users(id),
    submitted_at                TIMESTAMPTZ     NOT NULL,
    acknowledgement_reference   VARCHAR(100),
    document_id                 BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    created_at                  TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V010_regulatory_reporting.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t010_regulatory_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All regulatory reporting table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V010_regulatory_reporting.sql db/tests/t010_regulatory_test.sql
git commit -m "feat: add regulatory reporting tables — templates, filing calendar, report runs, validation, submissions"
```

---

### Task 12: AML/KYC & Compliance Tables (V011)

**Files:**
- Create: `db/migrations/V011_aml_kyc.sql`
- Create: `db/tests/t011_aml_kyc_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t011_aml_kyc_test.sql`:

```sql
-- Test: AML/KYC & Compliance tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_kyc_profiles')),
    'aml_kyc_profiles should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_kyc_documents')),
    'aml_kyc_documents should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_screening_runs')),
    'aml_screening_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_screening_hits')),
    'aml_screening_hits should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_alert_rules')),
    'aml_alert_rules should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_transaction_alerts')),
    'aml_transaction_alerts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_cases')),
    'aml_cases should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_case_alerts')),
    'aml_case_alerts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_case_notes')),
    'aml_case_notes should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_str_filings')),
    'aml_str_filings should exist';

  -- Unique: aml_kyc_profiles.client_id (one profile per client)
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'aml_kyc_profiles' AND kcu.column_name = 'client_id' AND tc.constraint_type = 'UNIQUE'
  )), 'aml_kyc_profiles.client_id should be unique';

  -- Unique: (case_id, alert_id) on aml_case_alerts
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'aml_case_alerts' AND constraint_type = 'UNIQUE'
  )), 'aml_case_alerts should have unique (case_id, alert_id)';

  -- JSONB: aml_alert_rules.rule_config
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'aml_alert_rules' AND column_name = 'rule_config'),
    'aml_alert_rules.rule_config should be JSONB';

  RAISE NOTICE 'All AML/KYC table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t011_aml_kyc_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V011_aml_kyc.sql`:

```sql
-- V011: AML/KYC & Compliance (Module 09)
-- Prefix: aml_
-- Dependencies: V001 (core_users), V002 (doc_documents), V004 (cst_clients)

BEGIN;

-- ============================================================
-- aml_kyc_profiles: Client KYC record (one per client)
-- ============================================================
CREATE TABLE aml_kyc_profiles (
    id                  BIGSERIAL       PRIMARY KEY,
    client_id           BIGINT          UNIQUE NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    kyc_status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                        CHECK (kyc_status IN ('pending', 'verified', 'expired', 'rejected')),
    risk_rating         VARCHAR(10)     NOT NULL DEFAULT 'medium'
                                        CHECK (risk_rating IN ('low', 'medium', 'high')),
    verification_method VARCHAR(10)     CHECK (verification_method IN ('manual', 'e_kyc')),
    verified_by         BIGINT          REFERENCES core_users(id),
    verified_at         TIMESTAMPTZ,
    next_review_date    DATE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_kyc_documents: KYC documents collected
-- ============================================================
CREATE TABLE aml_kyc_documents (
    id              BIGSERIAL       PRIMARY KEY,
    kyc_profile_id  BIGINT          NOT NULL REFERENCES aml_kyc_profiles(id) ON DELETE RESTRICT,
    document_type   VARCHAR(30)     NOT NULL
                                    CHECK (document_type IN (
                                        'national_id', 'passport', 'tin',
                                        'trade_licence', 'board_resolution', 'proof_of_address'
                                    )),
    document_number VARCHAR(100),
    expiry_date     DATE,
    document_id     BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    status          VARCHAR(20)     NOT NULL DEFAULT 'collected'
                                    CHECK (status IN ('collected', 'verified', 'expired')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_screening_runs: Sanctions/PEP screening execution
-- ============================================================
CREATE TABLE aml_screening_runs (
    id              BIGSERIAL       PRIMARY KEY,
    kyc_profile_id  BIGINT          NOT NULL REFERENCES aml_kyc_profiles(id) ON DELETE RESTRICT,
    screening_type  VARCHAR(20)     NOT NULL
                                    CHECK (screening_type IN ('onboarding', 'periodic', 'triggered')),
    screened_against VARCHAR(20)    NOT NULL
                                    CHECK (screened_against IN ('sanctions_list', 'pep_list', 'adverse_media')),
    result          VARCHAR(20)     NOT NULL
                                    CHECK (result IN ('clear', 'hit', 'false_positive')),
    screened_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_screening_hits: Individual hits from screening
-- ============================================================
CREATE TABLE aml_screening_hits (
    id              BIGSERIAL       PRIMARY KEY,
    screening_run_id BIGINT         NOT NULL REFERENCES aml_screening_runs(id) ON DELETE RESTRICT,
    matched_name    VARCHAR(300)    NOT NULL,
    matched_list    VARCHAR(200)    NOT NULL,
    match_score     NUMERIC(5,2),
    disposition     VARCHAR(20)     NOT NULL DEFAULT 'pending_review'
                                    CHECK (disposition IN ('pending_review', 'confirmed_match', 'false_positive')),
    reviewed_by     BIGINT          REFERENCES core_users(id),
    reviewed_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_alert_rules: Configurable AML monitoring rules
-- ============================================================
CREATE TABLE aml_alert_rules (
    id              BIGSERIAL       PRIMARY KEY,
    rule_code       VARCHAR(50)     UNIQUE NOT NULL,
    rule_name       VARCHAR(200)    NOT NULL,
    description     TEXT,
    rule_config     JSONB           NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_transaction_alerts: Rule-based AML surveillance alerts
-- ============================================================
CREATE TABLE aml_transaction_alerts (
    id                          BIGSERIAL       PRIMARY KEY,
    alert_rule_code             VARCHAR(50)     NOT NULL,
    alert_rule_description      TEXT,
    client_id                   BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    triggered_by_entity_type    VARCHAR(30)     NOT NULL,
    triggered_by_entity_id      BIGINT          NOT NULL,
    alert_date                  DATE            NOT NULL,
    severity                    VARCHAR(10)     NOT NULL
                                                CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status                      VARCHAR(20)     NOT NULL DEFAULT 'new'
                                                CHECK (status IN (
                                                    'new', 'investigating', 'escalated',
                                                    'closed_no_action', 'str_filed'
                                                )),
    created_at                  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_cases: Investigation case management
-- ============================================================
CREATE TABLE aml_cases (
    id              BIGSERIAL       PRIMARY KEY,
    case_number     VARCHAR(30)     UNIQUE NOT NULL,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    case_type       VARCHAR(30)     NOT NULL
                                    CHECK (case_type IN (
                                        'kyc_review', 'transaction_alert',
                                        'regulator_query', 'internal_escalation'
                                    )),
    status          VARCHAR(20)     NOT NULL DEFAULT 'open'
                                    CHECK (status IN ('open', 'investigating', 'pending_info', 'closed', 'str_filed')),
    priority        VARCHAR(10)     NOT NULL DEFAULT 'medium'
                                    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    assigned_to     BIGINT          REFERENCES core_users(id),
    opened_at       TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    closed_at       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_case_alerts: Alerts linked to a case
-- ============================================================
CREATE TABLE aml_case_alerts (
    id              BIGSERIAL       PRIMARY KEY,
    case_id         BIGINT          NOT NULL REFERENCES aml_cases(id) ON DELETE RESTRICT,
    alert_id        BIGINT          NOT NULL REFERENCES aml_transaction_alerts(id) ON DELETE RESTRICT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (case_id, alert_id)
);

-- ============================================================
-- aml_case_notes: Investigation notes and timeline
-- ============================================================
CREATE TABLE aml_case_notes (
    id              BIGSERIAL       PRIMARY KEY,
    case_id         BIGINT          NOT NULL REFERENCES aml_cases(id) ON DELETE RESTRICT,
    note            TEXT            NOT NULL,
    noted_by        BIGINT          NOT NULL REFERENCES core_users(id),
    noted_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- aml_str_filings: Suspicious Transaction Reports to BFIU
-- ============================================================
CREATE TABLE aml_str_filings (
    id              BIGSERIAL       PRIMARY KEY,
    case_id         BIGINT          NOT NULL REFERENCES aml_cases(id) ON DELETE RESTRICT,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    filing_reference VARCHAR(100),
    filed_to        VARCHAR(10)     NOT NULL DEFAULT 'bfiu',
    filed_by        BIGINT          NOT NULL REFERENCES core_users(id),
    filed_at        TIMESTAMPTZ     NOT NULL,
    document_id     BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V011_aml_kyc.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t011_aml_kyc_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All AML/KYC table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V011_aml_kyc.sql db/tests/t011_aml_kyc_test.sql
git commit -m "feat: add AML/KYC tables — KYC profiles, screening, alerts, cases, STR filings"
```

---

### Task 13: Client Portal Tables (V012)

**Files:**
- Create: `db/migrations/V012_client_portal.sql`
- Create: `db/tests/t012_client_portal_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t012_client_portal_test.sql`:

```sql
-- Test: Client Portal tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_users')),
    'portal_users should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_sessions')),
    'portal_sessions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_instructions')),
    'portal_instructions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_statement_requests')),
    'portal_statement_requests should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_fpi_accounts')),
    'portal_fpi_accounts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_remittances')),
    'portal_remittances should exist';

  -- FK: portal_users.client_id → cst_clients
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'portal_users' AND kcu.column_name = 'client_id'
  )), 'portal_users.client_id should FK to cst_clients';

  -- JSONB: portal_instructions.payload
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'portal_instructions' AND column_name = 'payload'),
    'portal_instructions.payload should be JSONB';

  RAISE NOTICE 'All client portal table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t012_client_portal_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V012_client_portal.sql`:

```sql
-- V012: Client & Investor Portal (Module 10)
-- Prefix: portal_
-- Dependencies: V001 (core_users), V002 (doc_documents), V004 (cst_clients)

BEGIN;

-- ============================================================
-- portal_users: External portal user accounts
-- ============================================================
CREATE TABLE portal_users (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    username        VARCHAR(100)    UNIQUE NOT NULL,
    email           VARCHAR(255)    UNIQUE NOT NULL,
    password_hash   VARCHAR(255)    NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- portal_sessions: Login session tracking
-- ============================================================
CREATE TABLE portal_sessions (
    id              BIGSERIAL       PRIMARY KEY,
    portal_user_id  BIGINT          NOT NULL REFERENCES portal_users(id) ON DELETE RESTRICT,
    session_token   VARCHAR(500)    UNIQUE NOT NULL,
    ip_address      INET,
    login_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ     NOT NULL
);

-- ============================================================
-- portal_instructions: Client-submitted instructions
-- ============================================================
CREATE TABLE portal_instructions (
    id              BIGSERIAL       PRIMARY KEY,
    portal_user_id  BIGINT          NOT NULL REFERENCES portal_users(id) ON DELETE RESTRICT,
    instruction_type VARCHAR(30)    NOT NULL
                                    CHECK (instruction_type IN (
                                        'settlement', 'transfer', 'rights_election', 'information_request'
                                    )),
    payload         JSONB           NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'submitted'
                                    CHECK (status IN ('submitted', 'received', 'processing', 'completed', 'rejected')),
    submitted_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    processed_by    BIGINT          REFERENCES core_users(id),
    processed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- portal_statement_requests: On-demand statement requests
-- ============================================================
CREATE TABLE portal_statement_requests (
    id              BIGSERIAL       PRIMARY KEY,
    portal_user_id  BIGINT          NOT NULL REFERENCES portal_users(id) ON DELETE RESTRICT,
    statement_type  VARCHAR(20)     NOT NULL
                                    CHECK (statement_type IN ('holdings', 'transactions', 'tax')),
    period_from     DATE            NOT NULL,
    period_to       DATE            NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'requested'
                                    CHECK (status IN ('requested', 'generating', 'ready', 'downloaded')),
    document_id     BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    requested_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- portal_fpi_accounts: FPI / NRB account tracking
-- ============================================================
CREATE TABLE portal_fpi_accounts (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    nita_reference  VARCHAR(50),
    fc_account_number VARCHAR(50),
    bank_name       VARCHAR(300),
    account_type    VARCHAR(10)     NOT NULL
                                    CHECK (account_type IN ('nita', 'fc')),
    status          VARCHAR(20)     NOT NULL DEFAULT 'active'
                                    CHECK (status IN ('active', 'closed')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- portal_remittances: Inward/outward FX remittance records
-- ============================================================
CREATE TABLE portal_remittances (
    id              BIGSERIAL       PRIMARY KEY,
    fpi_account_id  BIGINT          NOT NULL REFERENCES portal_fpi_accounts(id) ON DELETE RESTRICT,
    remittance_type VARCHAR(20)     NOT NULL
                                    CHECK (remittance_type IN ('inward', 'outward', 'repatriation')),
    amount          NUMERIC(18,4)   NOT NULL,
    purpose         TEXT,
    bank_reference  VARCHAR(100),
    remittance_date DATE            NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'completed', 'rejected')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V012_client_portal.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t012_client_portal_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All client portal table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V012_client_portal.sql db/tests/t012_client_portal_test.sql
git commit -m "feat: add client portal tables — portal users, sessions, instructions, statements, FPI accounts, remittances"
```

---

### Task 14: HR & Payroll Tables (V013)

**Files:**
- Create: `db/migrations/V013_hr_payroll.sql`
- Create: `db/tests/t013_hr_payroll_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t013_hr_payroll_test.sql`:

```sql
-- Test: HR & Payroll tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_employees')),
    'hr_employees should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_salary_structures')),
    'hr_salary_structures should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_salary_components')),
    'hr_salary_components should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_employee_salaries')),
    'hr_employee_salaries should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_payroll_runs')),
    'hr_payroll_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_payroll_lines')),
    'hr_payroll_lines should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_leave_types')),
    'hr_leave_types should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_leave_balances')),
    'hr_leave_balances should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_leave_requests')),
    'hr_leave_requests should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'hr_attendance')),
    'hr_attendance should exist';

  -- FK: hr_employees.department_id → gl_cost_centres
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'hr_employees' AND kcu.column_name = 'department_id'
  )), 'hr_employees.department_id should FK to gl_cost_centres';

  -- Self-referencing: hr_employees.reporting_to
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'hr_employees' AND kcu.column_name = 'reporting_to'
  )), 'hr_employees.reporting_to should self-reference';

  -- Unique: (payroll_month, payroll_year) on hr_payroll_runs
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'hr_payroll_runs' AND constraint_type = 'UNIQUE'
  )), 'hr_payroll_runs should have unique (payroll_month, payroll_year)';

  -- Unique: (employee_id, attendance_date) on hr_attendance
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'hr_attendance' AND constraint_type = 'UNIQUE'
  )), 'hr_attendance should have unique (employee_id, attendance_date)';

  -- Unique: (employee_id, leave_type_id, year) on hr_leave_balances
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'hr_leave_balances' AND constraint_type = 'UNIQUE'
  )), 'hr_leave_balances should have unique (employee_id, leave_type_id, year)';

  RAISE NOTICE 'All HR & Payroll table tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t013_hr_payroll_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V013_hr_payroll.sql`:

```sql
-- V013: HR & Payroll (Module 11)
-- Prefix: hr_
-- Dependencies: V001 (core_users), V003 (gl_cost_centres)

BEGIN;

-- ============================================================
-- hr_employees: Staff master
-- ============================================================
CREATE TABLE hr_employees (
    id                  BIGSERIAL       PRIMARY KEY,
    user_id             BIGINT          UNIQUE REFERENCES core_users(id),
    employee_code       VARCHAR(20)     UNIQUE NOT NULL,
    full_name           VARCHAR(300)    NOT NULL,
    designation         VARCHAR(100),
    department_id       BIGINT          REFERENCES gl_cost_centres(id) ON DELETE RESTRICT,
    date_of_joining     DATE            NOT NULL,
    date_of_leaving     DATE,
    employment_status   VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (employment_status IN ('active', 'on_leave', 'terminated')),
    reporting_to        BIGINT          REFERENCES hr_employees(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_salary_structures: Salary component definitions
-- ============================================================
CREATE TABLE hr_salary_structures (
    id              BIGSERIAL       PRIMARY KEY,
    structure_name  VARCHAR(200)    NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_salary_components: Components within a structure
-- ============================================================
CREATE TABLE hr_salary_components (
    id                  BIGSERIAL       PRIMARY KEY,
    salary_structure_id BIGINT          NOT NULL REFERENCES hr_salary_structures(id) ON DELETE RESTRICT,
    component_name      VARCHAR(50)     NOT NULL,
    component_type      VARCHAR(20)     NOT NULL
                                        CHECK (component_type IN ('earning', 'deduction')),
    calculation_method  VARCHAR(30)     NOT NULL
                                        CHECK (calculation_method IN ('fixed', 'percentage_of_basic')),
    default_amount      NUMERIC(18,4),
    default_percentage  NUMERIC(8,4),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_employee_salaries: Employee's assigned salary structure
-- ============================================================
CREATE TABLE hr_employee_salaries (
    id                  BIGSERIAL       PRIMARY KEY,
    employee_id         BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    salary_structure_id BIGINT          NOT NULL REFERENCES hr_salary_structures(id) ON DELETE RESTRICT,
    basic_salary        NUMERIC(18,4)   NOT NULL,
    effective_from      DATE            NOT NULL,
    effective_to        DATE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_payroll_runs: Monthly payroll execution
-- ============================================================
CREATE TABLE hr_payroll_runs (
    id              BIGSERIAL       PRIMARY KEY,
    payroll_month   INTEGER         NOT NULL,
    payroll_year    INTEGER         NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                    CHECK (status IN ('draft', 'calculated', 'approved', 'paid')),
    calculated_by   BIGINT          REFERENCES core_users(id),
    approved_by     BIGINT          REFERENCES core_users(id),
    total_gross     NUMERIC(18,4),
    total_deductions NUMERIC(18,4),
    total_net       NUMERIC(18,4),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (payroll_month, payroll_year)
);

-- ============================================================
-- hr_payroll_lines: Per-employee payroll breakdown
-- ============================================================
CREATE TABLE hr_payroll_lines (
    id              BIGSERIAL       PRIMARY KEY,
    payroll_run_id  BIGINT          NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE RESTRICT,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    component_id    BIGINT          NOT NULL REFERENCES hr_salary_components(id) ON DELETE RESTRICT,
    amount          NUMERIC(18,4)   NOT NULL,
    is_deduction    BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_leave_types: Leave type definitions
-- ============================================================
CREATE TABLE hr_leave_types (
    id                  BIGSERIAL       PRIMARY KEY,
    leave_name          VARCHAR(50)     UNIQUE NOT NULL,
    max_days_per_year   INTEGER         NOT NULL,
    is_paid             BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_leave_balances: Current leave balance per employee per year
-- ============================================================
CREATE TABLE hr_leave_balances (
    id              BIGSERIAL       PRIMARY KEY,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    leave_type_id   BIGINT          NOT NULL REFERENCES hr_leave_types(id) ON DELETE RESTRICT,
    year            INTEGER         NOT NULL,
    entitled_days   INTEGER         NOT NULL,
    used_days       INTEGER         NOT NULL DEFAULT 0,
    remaining_days  INTEGER         NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, leave_type_id, year),
    CONSTRAINT chk_hr_leave_balances CHECK (remaining_days = entitled_days - used_days)
);

-- ============================================================
-- hr_leave_requests: Leave applications
-- ============================================================
CREATE TABLE hr_leave_requests (
    id              BIGSERIAL       PRIMARY KEY,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    leave_type_id   BIGINT          NOT NULL REFERENCES hr_leave_types(id) ON DELETE RESTRICT,
    from_date       DATE            NOT NULL,
    to_date         DATE            NOT NULL,
    days            INTEGER         NOT NULL,
    reason          TEXT,
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    approved_by     BIGINT          REFERENCES core_users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- hr_attendance: Daily attendance log
-- ============================================================
CREATE TABLE hr_attendance (
    id              BIGSERIAL       PRIMARY KEY,
    employee_id     BIGINT          NOT NULL REFERENCES hr_employees(id) ON DELETE RESTRICT,
    attendance_date DATE            NOT NULL,
    check_in        TIMESTAMPTZ,
    check_out       TIMESTAMPTZ,
    status          VARCHAR(20)     NOT NULL
                                    CHECK (status IN ('present', 'absent', 'half_day', 'on_leave', 'holiday')),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, attendance_date)
);

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V013_hr_payroll.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t013_hr_payroll_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All HR & Payroll table tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V013_hr_payroll.sql db/tests/t013_hr_payroll_test.sql
git commit -m "feat: add HR & payroll tables — employees, salary structures, payroll, leave, attendance"
```

---

### Task 15: Triggers (V014)

**Files:**
- Create: `db/migrations/V014_triggers.sql`
- Create: `db/tests/t014_triggers_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t014_triggers_test.sql`:

```sql
-- Test: Triggers exist
DO $$
BEGIN
  -- Audit log trigger function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_audit_log_trigger' AND routine_type = 'FUNCTION'
  )), 'fn_audit_log_trigger function should exist';

  -- GL balance check function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_gl_journal_balance_check' AND routine_type = 'FUNCTION'
  )), 'fn_gl_journal_balance_check function should exist';

  -- updated_at trigger function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_set_updated_at' AND routine_type = 'FUNCTION'
  )), 'fn_set_updated_at function should exist';

  -- Verify audit triggers are attached to critical tables
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'cst_holdings' AND trigger_name LIKE '%audit%'
  )), 'cst_holdings should have an audit trigger';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'stl_settlement_instructions' AND trigger_name LIKE '%audit%'
  )), 'stl_settlement_instructions should have an audit trigger';

  -- Verify updated_at triggers exist on key tables
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'core_users' AND trigger_name LIKE '%updated_at%'
  )), 'core_users should have an updated_at trigger';

  -- Verify immutability: audit_log has no update/delete triggers allowing modification
  -- (We test by ensuring no UPDATE trigger exists on core_audit_log)
  ASSERT (NOT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'core_audit_log' AND event_manipulation = 'UPDATE'
  )), 'core_audit_log should not have UPDATE triggers';

  RAISE NOTICE 'All trigger tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t014_triggers_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V014_triggers.sql`:

```sql
-- V014: Triggers
-- Dependencies: All table migrations (V001-V013)

BEGIN;

-- ============================================================
-- 1. updated_at auto-update trigger function
-- ============================================================
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to all tables that have an updated_at column
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOR tbl IN
        SELECT table_name FROM information_schema.columns
        WHERE column_name = 'updated_at'
          AND table_schema = 'public'
          AND table_name != 'core_audit_log'
        GROUP BY table_name
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at
             BEFORE UPDATE ON %I
             FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at()',
            tbl, tbl
        );
    END LOOP;
END $$;

-- ============================================================
-- 2. Centralized audit log trigger function
-- ============================================================
CREATE OR REPLACE FUNCTION fn_audit_log_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO core_audit_log (table_name, record_id, action, new_data, performed_at)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', to_jsonb(NEW), NOW());
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO core_audit_log (table_name, record_id, action, old_data, new_data, performed_at)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), NOW());
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO core_audit_log (table_name, record_id, action, old_data, performed_at)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', to_jsonb(OLD), NOW());
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Apply audit triggers to critical tables
DO $$
DECLARE
    tbl TEXT;
    critical_tables TEXT[] := ARRAY[
        -- Custody
        'cst_clients', 'cst_custody_accounts', 'cst_holdings',
        'cst_holding_movements', 'cst_pledges', 'cst_account_transfers',
        -- Settlement
        'stl_settlement_instructions', 'stl_contract_notes',
        'stl_settlement_batches', 'stl_failed_trades',
        -- Corporate Actions
        'ca_events', 'ca_entitlements', 'ca_income_distributions',
        -- Fund
        'fund_funds', 'fund_bank_accounts', 'fund_cash_transactions',
        'fund_nav_calculations', 'fund_unit_transactions',
        -- GL
        'gl_journal_entries', 'gl_journal_lines',
        -- Billing
        'bil_invoices', 'bil_payments',
        -- AML
        'aml_kyc_profiles', 'aml_transaction_alerts', 'aml_cases', 'aml_str_filings',
        -- Regulatory
        'reg_report_runs', 'reg_submissions',
        -- Approval
        'core_approval_requests'
    ];
BEGIN
    FOREACH tbl IN ARRAY critical_tables
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_audit
             AFTER INSERT OR UPDATE OR DELETE ON %I
             FOR EACH ROW EXECUTE FUNCTION fn_audit_log_trigger()',
            tbl, tbl
        );
    END LOOP;
END $$;

-- ============================================================
-- 3. GL journal entry balance check trigger
-- ============================================================
CREATE OR REPLACE FUNCTION fn_gl_journal_balance_check()
RETURNS TRIGGER AS $$
DECLARE
    total_debits  NUMERIC(18,4);
    total_credits NUMERIC(18,4);
BEGIN
    IF NEW.status = 'posted' AND (OLD.status IS NULL OR OLD.status != 'posted') THEN
        SELECT COALESCE(SUM(debit_amount), 0), COALESCE(SUM(credit_amount), 0)
        INTO total_debits, total_credits
        FROM gl_journal_lines
        WHERE journal_entry_id = NEW.id;

        IF total_debits != total_credits THEN
            RAISE EXCEPTION 'Journal entry % cannot be posted: debits (%) != credits (%)',
                NEW.entry_number, total_debits, total_credits;
        END IF;

        IF total_debits = 0 THEN
            RAISE EXCEPTION 'Journal entry % cannot be posted: no lines',
                NEW.entry_number;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_gl_journal_entries_balance_check
    BEFORE UPDATE ON gl_journal_entries
    FOR EACH ROW EXECUTE FUNCTION fn_gl_journal_balance_check();

-- ============================================================
-- 4. Immutability rules for core_audit_log and cst_holding_movements
-- ============================================================
CREATE OR REPLACE FUNCTION fn_prevent_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Modifications to % are not allowed. This table is append-only.', TG_TABLE_NAME;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_core_audit_log_immutable
    BEFORE UPDATE OR DELETE ON core_audit_log
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_modification();

CREATE TRIGGER trg_cst_holding_movements_immutable
    BEFORE UPDATE OR DELETE ON cst_holding_movements
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_modification();

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V014_triggers.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t014_triggers_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All trigger tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V014_triggers.sql db/tests/t014_triggers_test.sql
git commit -m "feat: add triggers — updated_at, audit log, GL balance check, immutability enforcement"
```

---

### Task 16: Indexes (V015)

**Files:**
- Create: `db/migrations/V015_indexes.sql`
- Create: `db/tests/t015_indexes_test.sql`

- [ ] **Step 1: Write the test file**

Create `db/tests/t015_indexes_test.sql`:

```sql
-- Test: Key indexes exist
DO $$
BEGIN
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_core_audit_log_table_record'
  )), 'idx_core_audit_log_table_record should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_core_audit_log_performed_at'
  )), 'idx_core_audit_log_performed_at should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_cst_holding_movements_account_asset_date'
  )), 'idx_cst_holding_movements_account_asset_date should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_stl_settlement_instructions_date_status'
  )), 'idx_stl_settlement_instructions_date_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_gl_journal_lines_account_id'
  )), 'idx_gl_journal_lines_account_id should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_gl_journal_entries_date_status'
  )), 'idx_gl_journal_entries_date_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_rec_breaks_status'
  )), 'idx_rec_breaks_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_reg_filing_calendar_due_date_status'
  )), 'idx_reg_filing_calendar_due_date_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_aml_transaction_alerts_client_status'
  )), 'idx_aml_transaction_alerts_client_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_aml_cases_status_assigned'
  )), 'idx_aml_cases_status_assigned should exist';

  RAISE NOTICE 'All index tests passed.';
END $$;
```

- [ ] **Step 2: Run test to verify it fails**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t015_indexes_test.sql -v ON_ERROR_STOP=1
```

Expected: FAIL.

- [ ] **Step 3: Write the migration**

Create `db/migrations/V015_indexes.sql`:

```sql
-- V015: Performance Indexes
-- Dependencies: All table migrations (V001-V013)

BEGIN;

-- Core
CREATE INDEX idx_core_audit_log_table_record ON core_audit_log (table_name, record_id);
CREATE INDEX idx_core_audit_log_performed_at ON core_audit_log (performed_at);
CREATE INDEX idx_core_audit_log_performed_by ON core_audit_log (performed_by);

-- Custody
CREATE INDEX idx_cst_holding_movements_account_asset_date
    ON cst_holding_movements (custody_account_id, asset_id, movement_date);

-- Settlement
CREATE INDEX idx_stl_settlement_instructions_date_status
    ON stl_settlement_instructions (settlement_date, status);
CREATE INDEX idx_stl_contract_notes_broker_status
    ON stl_contract_notes (broker_id, status);

-- Corporate Actions
CREATE INDEX idx_ca_events_asset_record_date ON ca_events (asset_id, record_date);

-- Fund
-- (fund_id, nav_date) is already covered by the UNIQUE constraint on fund_nav_calculations

-- General Ledger
CREATE INDEX idx_gl_journal_lines_account_id ON gl_journal_lines (account_id);
CREATE INDEX idx_gl_journal_entries_date_status ON gl_journal_entries (entry_date, status);

-- Reconciliation
CREATE INDEX idx_rec_breaks_status ON rec_breaks (status, recon_run_id);

-- Regulatory Reporting
CREATE INDEX idx_reg_filing_calendar_due_date_status ON reg_filing_calendar (due_date, status);

-- AML/KYC
CREATE INDEX idx_aml_transaction_alerts_client_status
    ON aml_transaction_alerts (client_id, status);
CREATE INDEX idx_aml_cases_status_assigned ON aml_cases (status, assigned_to);

-- HR
-- (employee_id, attendance_date) is already covered by the UNIQUE constraint on hr_attendance

COMMIT;
```

- [ ] **Step 4: Run the migration**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/migrations/V015_indexes.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/tests/t015_indexes_test.sql -v ON_ERROR_STOP=1
```

Expected: `NOTICE: All index tests passed.`

- [ ] **Step 6: Commit**

```bash
git add db/migrations/V015_indexes.sql db/tests/t015_indexes_test.sql
git commit -m "feat: add performance indexes across all modules"
```

---

### Task 17: Reference Data Seed & Full Validation

**Files:**
- Create: `db/seed/seed_reference_data.sql`

- [ ] **Step 1: Create the seed data script**

Create `db/seed/seed_reference_data.sql`:

```sql
-- Seed: Reference data for initial system setup
-- Run after all migrations. Idempotent (uses ON CONFLICT DO NOTHING).

BEGIN;

-- Default retention policies (7 years per Rule 14(3))
INSERT INTO doc_retention_policies (document_type, retention_years, action_on_expiry) VALUES
    ('agreement', 7, 'review'),
    ('kyc', 7, 'review'),
    ('correspondence', 7, 'archive'),
    ('report', 7, 'archive'),
    ('contract_note', 7, 'archive'),
    ('regulatory_filing', 10, 'archive')
ON CONFLICT (document_type) DO NOTHING;

-- Default leave types
INSERT INTO hr_leave_types (leave_name, max_days_per_year, is_paid) VALUES
    ('annual', 15, TRUE),
    ('sick', 14, TRUE),
    ('casual', 10, TRUE),
    ('maternity', 112, TRUE)
ON CONFLICT (leave_name) DO NOTHING;

-- Default system settings
INSERT INTO core_settings (key, value, description) VALUES
    ('settlement.default_cycle', 'T2', 'Default settlement cycle type'),
    ('report.due_day', '10', 'Day of month BSEC reports are due'),
    ('retention.default_years', '7', 'Default document retention period in years'),
    ('system.timezone', 'Asia/Dhaka', 'System timezone')
ON CONFLICT (key) DO NOTHING;

COMMIT;
```

- [ ] **Step 2: Run the seed script**

```bash
psql -h localhost -U postgres -d custodian_erp -f db/seed/seed_reference_data.sql -v ON_ERROR_STOP=1
```

- [ ] **Step 3: Run full validation — count all tables**

```bash
psql -h localhost -U postgres -d custodian_erp -c "
SELECT COUNT(*) AS table_count
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
"
```

Expected: `table_count = 100`

- [ ] **Step 4: Run all tests**

```bash
bash db/run_tests.sh
```

Expected: `Results: 15 passed, 0 failed`

- [ ] **Step 5: Commit**

```bash
git add db/seed/seed_reference_data.sql
git commit -m "feat: add reference data seed — retention policies, leave types, system settings"
```
