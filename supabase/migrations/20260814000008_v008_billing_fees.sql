-- V008: Billing & Fees (Module 06)
-- Prefix: bil_
-- Dependencies: V001 (core_users), V003 (gl_journal_entries), V004 (cst_clients)

BEGIN;

-- ============================================================
-- bil_fee_schedules: Fee structure templates
-- ============================================================
CREATE TABLE bil_fee_schedules (
    id                  BIGSERIAL       PRIMARY KEY,
    schedule_name       VARCHAR(200)    NOT NULL,
    fee_type            VARCHAR(30)     NOT NULL
                                        CHECK (fee_type IN ('custody', 'safekeeping', 'transaction', 'account_maintenance')),
    calculation_method  VARCHAR(20)     NOT NULL
                                        CHECK (calculation_method IN ('flat', 'percentage', 'tiered')),
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_fee_tiers: Tier breakpoints for tiered fees
-- ============================================================
CREATE TABLE bil_fee_tiers (
    id              BIGSERIAL       PRIMARY KEY,
    fee_schedule_id BIGINT          NOT NULL REFERENCES bil_fee_schedules(id) ON DELETE RESTRICT,
    tier_from       NUMERIC(18,4)   NOT NULL,
    tier_to         NUMERIC(18,4),
    rate            NUMERIC(8,6),
    flat_amount     NUMERIC(18,4),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_client_fee_assignments: Fee schedule per client
-- ============================================================
CREATE TABLE bil_client_fee_assignments (
    id              BIGSERIAL       PRIMARY KEY,
    client_id       BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    fee_schedule_id BIGINT          NOT NULL REFERENCES bil_fee_schedules(id) ON DELETE RESTRICT,
    effective_from  DATE            NOT NULL,
    effective_to    DATE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_invoices: Generated invoices
-- ============================================================
CREATE TABLE bil_invoices (
    id                  BIGSERIAL       PRIMARY KEY,
    client_id           BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    invoice_number      VARCHAR(30)     UNIQUE NOT NULL,
    billing_period_from DATE            NOT NULL,
    billing_period_to   DATE            NOT NULL,
    subtotal            NUMERIC(18,4)   NOT NULL,
    tax_amount          NUMERIC(18,4)   NOT NULL DEFAULT 0,
    total_amount        NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'draft'
                                        CHECK (status IN ('draft', 'issued', 'paid', 'overdue', 'cancelled')),
    issued_at           TIMESTAMPTZ,
    due_date            DATE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_invoice_lines: Invoice line items
-- ============================================================
CREATE TABLE bil_invoice_lines (
    id              BIGSERIAL       PRIMARY KEY,
    invoice_id      BIGINT          NOT NULL REFERENCES bil_invoices(id) ON DELETE RESTRICT,
    fee_type        VARCHAR(30)     NOT NULL,
    description     TEXT,
    quantity        NUMERIC(18,4)   NOT NULL DEFAULT 1,
    unit_price      NUMERIC(18,4)   NOT NULL,
    line_amount     NUMERIC(18,4)   NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_payments: Payment receipts against invoices
-- ============================================================
CREATE TABLE bil_payments (
    id              BIGSERIAL       PRIMARY KEY,
    invoice_id      BIGINT          NOT NULL REFERENCES bil_invoices(id) ON DELETE RESTRICT,
    payment_date    DATE            NOT NULL,
    amount          NUMERIC(18,4)   NOT NULL,
    payment_method  VARCHAR(20)     NOT NULL
                                    CHECK (payment_method IN ('bank_transfer', 'cheque', 'adjustment')),
    reference_number VARCHAR(100),
    received_by     BIGINT          REFERENCES core_users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- ============================================================
-- bil_accruals: Fee accruals not yet invoiced
-- ============================================================
CREATE TABLE bil_accruals (
    id                  BIGSERIAL       PRIMARY KEY,
    client_id           BIGINT          NOT NULL REFERENCES cst_clients(id) ON DELETE RESTRICT,
    fee_schedule_id     BIGINT          NOT NULL REFERENCES bil_fee_schedules(id) ON DELETE RESTRICT,
    accrual_period_from DATE            NOT NULL,
    accrual_period_to   DATE            NOT NULL,
    accrued_amount      NUMERIC(18,4)   NOT NULL,
    status              VARCHAR(20)     NOT NULL DEFAULT 'accrued'
                                        CHECK (status IN ('accrued', 'invoiced', 'reversed')),
    journal_entry_id    BIGINT          REFERENCES gl_journal_entries(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMIT;
