-- V023: Asset registry intake
-- Dependencies: V004 (cst_assets, cst_custody_accounts), V007 (fund_funds),
--               V002 (doc_documents), V001 (core_users)
--
-- The asset manager submits a holdings statement; the custodian verifies it
-- line by line. Only a verified line posts to the immutable movement ledger,
-- so nothing enters the registry on the asset manager's word alone.

BEGIN;

CREATE TABLE cst_asset_submissions (
    id              BIGSERIAL       PRIMARY KEY,
    fund_id         BIGINT          NOT NULL REFERENCES fund_funds(id) ON DELETE RESTRICT,
    document_id     BIGINT          REFERENCES doc_documents(id) ON DELETE RESTRICT,
    file_name       VARCHAR(300)    NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'submitted'
                                    CHECK (status IN ('submitted', 'part_verified', 'verified', 'rejected')),
    submitted_by    BIGINT          NOT NULL REFERENCES core_users(id),
    submitted_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cst_asset_submissions_fund ON cst_asset_submissions (fund_id);

CREATE TABLE cst_asset_submission_lines (
    id              BIGSERIAL       PRIMARY KEY,
    submission_id   BIGINT          NOT NULL REFERENCES cst_asset_submissions(id) ON DELETE RESTRICT,
    asset_id        BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    quantity        NUMERIC(18,4)   NOT NULL,
    average_cost    NUMERIC(18,4),
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'verified', 'rejected')),
    verified_by     BIGINT          REFERENCES core_users(id),
    verified_at     TIMESTAMPTZ,
    reject_reason   TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_cst_submission_line_qty CHECK (quantity > 0)
);

CREATE INDEX idx_cst_asset_submission_lines_sub ON cst_asset_submission_lines (submission_id);

-- Each fund needs a custody account to hold its positions. The fund_ and cst_
-- domains were previously joined only implicitly.
ALTER TABLE fund_funds
    ADD COLUMN custody_account_id BIGINT REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT;

COMMIT;
