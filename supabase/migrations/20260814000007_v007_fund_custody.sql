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
