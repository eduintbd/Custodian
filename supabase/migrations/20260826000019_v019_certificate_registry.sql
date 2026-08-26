-- V019: E-certificate (non-BO) unit registry
-- Dependencies: V007 (fund_unit_holders, fund_unit_transactions),
--               V004 (cst_custody_accounts), V002 (doc_documents)
--
-- Dematerialised holdings map to CDBL BO accounts via cst_custody_accounts.cdbl_bo_id.
-- Certificate holdings had no representation at all. This adds the non-BO side.

BEGIN;

ALTER TABLE fund_unit_holders
    ADD COLUMN registry_type VARCHAR(20) NOT NULL DEFAULT 'demat_bo'
        CHECK (registry_type IN ('demat_bo', 'e_certificate'));

ALTER TABLE cst_custody_accounts
    ADD COLUMN holding_form VARCHAR(20) NOT NULL DEFAULT 'dematerialised'
        CHECK (holding_form IN ('dematerialised', 'certificate'));

CREATE TABLE fund_unit_certificates (
    id                  BIGSERIAL       PRIMARY KEY,
    unit_holder_id      BIGINT          NOT NULL REFERENCES fund_unit_holders(id) ON DELETE RESTRICT,
    unit_transaction_id BIGINT          REFERENCES fund_unit_transactions(id) ON DELETE RESTRICT,
    certificate_number  VARCHAR(50)     UNIQUE NOT NULL,
    folio_number        VARCHAR(50)     NOT NULL,
    distinctive_from    NUMERIC(18,4)   NOT NULL,
    distinctive_to      NUMERIC(18,4)   NOT NULL,
    units               NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (status IN ('active', 'cancelled')),
    issued_at           TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    issued_by           BIGINT          REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_fund_unit_cert_range CHECK (distinctive_to >= distinctive_from),
    CONSTRAINT chk_fund_unit_cert_units CHECK (units = distinctive_to - distinctive_from + 1)
);

CREATE INDEX idx_fund_unit_certificates_holder ON fund_unit_certificates (unit_holder_id);

-- Physical scrip custody and asset manager holdings statements had no document type.
ALTER TABLE doc_documents DROP CONSTRAINT IF EXISTS doc_documents_document_type_check;
ALTER TABLE doc_documents ADD CONSTRAINT doc_documents_document_type_check
    CHECK (document_type IN (
        'agreement', 'kyc', 'correspondence', 'report',
        'contract_note', 'regulatory_filing', 'certificate', 'holding_statement'
    ));

COMMIT;
