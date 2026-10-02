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
