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
