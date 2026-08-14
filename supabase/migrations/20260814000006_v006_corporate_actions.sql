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
