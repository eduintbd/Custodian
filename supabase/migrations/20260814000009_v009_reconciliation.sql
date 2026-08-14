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
