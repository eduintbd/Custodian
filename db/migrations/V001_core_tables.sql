-- V001: Core / Cross-Cutting Tables
-- Prefix: core_
-- Dependencies: none

BEGIN;

-- ============================================================
-- core_users: System users (internal staff)
-- ============================================================
CREATE TABLE core_users (
    id              BIGSERIAL       PRIMARY KEY,
    username        VARCHAR(100)    UNIQUE NOT NULL,
    email           VARCHAR(255)    UNIQUE NOT NULL,
    password_hash   VARCHAR(255)    NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_roles: Named roles for RBAC
-- ============================================================
CREATE TABLE core_roles (
    id              BIGSERIAL       PRIMARY KEY,
    name            VARCHAR(100)    UNIQUE NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_permissions: Granular permissions
-- ============================================================
CREATE TABLE core_permissions (
    id              BIGSERIAL       PRIMARY KEY,
    code            VARCHAR(100)    UNIQUE NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_role_permissions: Role ↔ Permission mapping
-- ============================================================
CREATE TABLE core_role_permissions (
    role_id         BIGINT          NOT NULL REFERENCES core_roles(id) ON DELETE RESTRICT,
    permission_id   BIGINT          NOT NULL REFERENCES core_permissions(id) ON DELETE RESTRICT,
    PRIMARY KEY (role_id, permission_id)
);

-- ============================================================
-- core_user_roles: User ↔ Role mapping
-- ============================================================
CREATE TABLE core_user_roles (
    user_id         BIGINT          NOT NULL REFERENCES core_users(id) ON DELETE RESTRICT,
    role_id         BIGINT          NOT NULL REFERENCES core_roles(id) ON DELETE RESTRICT,
    PRIMARY KEY (user_id, role_id)
);

-- ============================================================
-- core_audit_log: Centralized, append-only audit trail
-- ============================================================
CREATE TABLE core_audit_log (
    id              BIGSERIAL       PRIMARY KEY,
    table_name      VARCHAR(100)    NOT NULL,
    record_id       BIGINT          NOT NULL,
    action          VARCHAR(10)     NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
    old_data        JSONB,
    new_data        JSONB,
    performed_by    BIGINT          REFERENCES core_users(id),
    performed_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    ip_address      INET
);

-- ============================================================
-- core_approval_requests: Maker-checker workflow
-- ============================================================
CREATE TABLE core_approval_requests (
    id              BIGSERIAL       PRIMARY KEY,
    entity_type     VARCHAR(100)    NOT NULL,
    entity_id       BIGINT          NOT NULL,
    action          VARCHAR(50)     NOT NULL,
    requested_by    BIGINT          NOT NULL REFERENCES core_users(id),
    approved_by     BIGINT          REFERENCES core_users(id),
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                                    CHECK (status IN ('pending', 'approved', 'rejected')),
    remarks         TEXT,
    requested_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_notifications: Alerts to staff and clients
-- ============================================================
CREATE TABLE core_notifications (
    id              BIGSERIAL       PRIMARY KEY,
    recipient_type  VARCHAR(20)     NOT NULL CHECK (recipient_type IN ('staff', 'client')),
    recipient_id    BIGINT          NOT NULL,
    channel         VARCHAR(20)     NOT NULL CHECK (channel IN ('email', 'sms', 'in_app')),
    subject         VARCHAR(500)    NOT NULL,
    body            TEXT,
    is_read         BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- core_settings: System-wide config key-value store
-- ============================================================
CREATE TABLE core_settings (
    id              BIGSERIAL       PRIMARY KEY,
    key             VARCHAR(200)    UNIQUE NOT NULL,
    value           TEXT            NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
