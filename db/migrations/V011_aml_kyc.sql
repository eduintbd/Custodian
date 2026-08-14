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
