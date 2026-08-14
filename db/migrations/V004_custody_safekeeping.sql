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
