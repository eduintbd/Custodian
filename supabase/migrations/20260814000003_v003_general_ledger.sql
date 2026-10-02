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
