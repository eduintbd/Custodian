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
