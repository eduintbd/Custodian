-- V021: Trustee reporting
-- Dependencies: V010 (reg_*), V007 (fund_funds, fund_trustees, fund_nav_calculations)
--
-- reg_report_templates.regulator admitted only bsec | bangladesh_bank | internal,
-- so Sandhani Life and BGIC could not be a report destination. reg_report_runs
-- also had no fund_id, making fund-level reporting impossible.

BEGIN;

CREATE TABLE reg_regulators (
    id              BIGSERIAL       PRIMARY KEY,
    code            VARCHAR(30)     UNIQUE NOT NULL,
    name            VARCHAR(300)    NOT NULL,
    regulator_type  VARCHAR(20)     NOT NULL
                                    CHECK (regulator_type IN ('regulator', 'trustee', 'internal')),
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

ALTER TABLE reg_report_templates DROP CONSTRAINT IF EXISTS reg_report_templates_regulator_check;
ALTER TABLE reg_report_templates ADD CONSTRAINT reg_report_templates_regulator_check
    CHECK (regulator IN ('bsec', 'bangladesh_bank', 'internal', 'trustee'));

ALTER TABLE reg_report_templates DROP CONSTRAINT IF EXISTS reg_report_templates_report_type_check;
ALTER TABLE reg_report_templates ADD CONSTRAINT reg_report_templates_report_type_check
    CHECK (report_type IN (
        'rule_15_monthly', 'holdings', 'transactions',
        'fx_repatriation', 'ad_hoc', 'board_mis', 'trustee_nav'
    ));

ALTER TABLE reg_report_runs
    ADD COLUMN fund_id BIGINT REFERENCES fund_funds(id) ON DELETE RESTRICT;

CREATE INDEX idx_reg_report_runs_fund ON reg_report_runs (fund_id);

-- Locks a generated report to the exact published NAV it reports on, so a
-- trustee report can never drift from the number it certifies.
CREATE TABLE reg_trustee_reports (
    id                  BIGSERIAL       PRIMARY KEY,
    report_run_id       BIGINT          NOT NULL REFERENCES reg_report_runs(id) ON DELETE RESTRICT,
    trustee_id          BIGINT          NOT NULL REFERENCES fund_trustees(id) ON DELETE RESTRICT,
    nav_calculation_id  BIGINT          NOT NULL REFERENCES fund_nav_calculations(id) ON DELETE RESTRICT,
    payload             JSONB           NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (report_run_id, nav_calculation_id)
);

ALTER TABLE reg_submissions DROP CONSTRAINT IF EXISTS reg_submissions_submitted_to_check;
ALTER TABLE reg_submissions ADD CONSTRAINT reg_submissions_submitted_to_check
    CHECK (submitted_to IN ('bsec', 'bangladesh_bank', 'trustee'));

COMMIT;
