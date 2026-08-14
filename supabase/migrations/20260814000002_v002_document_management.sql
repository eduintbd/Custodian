-- V002: Document Management (Module 12)
-- Prefix: doc_
-- Dependencies: V001 (core_users)
-- Placed early because many modules FK to doc_documents.

BEGIN;

-- ============================================================
-- doc_documents: Document metadata registry
-- ============================================================
CREATE TABLE doc_documents (
    id              BIGSERIAL       PRIMARY KEY,
    document_code   VARCHAR(50)     UNIQUE NOT NULL,
    title           VARCHAR(500)    NOT NULL,
    document_type   VARCHAR(30)     NOT NULL
                                    CHECK (document_type IN (
                                        'agreement', 'kyc', 'correspondence',
                                        'report', 'contract_note', 'regulatory_filing'
                                    )),
    storage_path    VARCHAR(1000)   NOT NULL,
    file_name       VARCHAR(300)    NOT NULL,
    file_size       BIGINT,
    mime_type       VARCHAR(100),
    uploaded_by     BIGINT          NOT NULL REFERENCES core_users(id),
    uploaded_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- doc_document_versions: Version history per document
-- ============================================================
CREATE TABLE doc_document_versions (
    id                  BIGSERIAL       PRIMARY KEY,
    document_id         BIGINT          NOT NULL REFERENCES doc_documents(id) ON DELETE RESTRICT,
    version_number      INTEGER         NOT NULL,
    storage_path        VARCHAR(1000)   NOT NULL,
    file_size           BIGINT,
    change_description  TEXT,
    created_by          BIGINT          NOT NULL REFERENCES core_users(id),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, version_number)
);

-- ============================================================
-- doc_document_links: Polymorphic links to entities across modules
-- ============================================================
CREATE TABLE doc_document_links (
    id                  BIGSERIAL       PRIMARY KEY,
    document_id         BIGINT          NOT NULL REFERENCES doc_documents(id) ON DELETE RESTRICT,
    linked_entity_type  VARCHAR(50)     NOT NULL,
    linked_entity_id    BIGINT          NOT NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, linked_entity_type, linked_entity_id)
);

-- ============================================================
-- doc_retention_policies: Retention rules by document type
-- ============================================================
CREATE TABLE doc_retention_policies (
    id                  BIGSERIAL       PRIMARY KEY,
    document_type       VARCHAR(30)     UNIQUE NOT NULL,
    retention_years     INTEGER         NOT NULL DEFAULT 7,
    action_on_expiry    VARCHAR(20)     NOT NULL DEFAULT 'review'
                                        CHECK (action_on_expiry IN ('archive', 'delete', 'review')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- doc_retention_tracker: Per-document retention status
-- ============================================================
CREATE TABLE doc_retention_tracker (
    id                  BIGSERIAL       PRIMARY KEY,
    document_id         BIGINT          UNIQUE NOT NULL REFERENCES doc_documents(id) ON DELETE RESTRICT,
    retention_policy_id BIGINT          NOT NULL REFERENCES doc_retention_policies(id) ON DELETE RESTRICT,
    retention_start_date DATE           NOT NULL,
    retention_end_date  DATE            NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'active'
                                        CHECK (status IN ('active', 'due_for_review', 'archived', 'destroyed')),
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
