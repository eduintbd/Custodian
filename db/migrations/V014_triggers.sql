-- V014: Triggers
-- Dependencies: All table migrations (V001-V013)

BEGIN;

-- ============================================================
-- 1. updated_at auto-update trigger function
-- ============================================================
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to all tables that have an updated_at column
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOR tbl IN
        SELECT table_name FROM information_schema.columns
        WHERE column_name = 'updated_at'
          AND table_schema = 'public'
          AND table_name != 'core_audit_log'
        GROUP BY table_name
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at
             BEFORE UPDATE ON %I
             FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at()',
            tbl, tbl
        );
    END LOOP;
END $$;

-- ============================================================
-- 2. Centralized audit log trigger function
-- ============================================================
CREATE OR REPLACE FUNCTION fn_audit_log_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO core_audit_log (table_name, record_id, action, new_data, performed_at)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', to_jsonb(NEW), NOW());
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO core_audit_log (table_name, record_id, action, old_data, new_data, performed_at)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), NOW());
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO core_audit_log (table_name, record_id, action, old_data, performed_at)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', to_jsonb(OLD), NOW());
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Apply audit triggers to critical tables
DO $$
DECLARE
    tbl TEXT;
    critical_tables TEXT[] := ARRAY[
        -- Custody
        'cst_clients', 'cst_custody_accounts', 'cst_holdings',
        'cst_holding_movements', 'cst_pledges', 'cst_account_transfers',
        -- Settlement
        'stl_settlement_instructions', 'stl_contract_notes',
        'stl_settlement_batches', 'stl_failed_trades',
        -- Corporate Actions
        'ca_events', 'ca_entitlements', 'ca_income_distributions',
        -- Fund
        'fund_funds', 'fund_bank_accounts', 'fund_cash_transactions',
        'fund_nav_calculations', 'fund_unit_transactions',
        -- GL
        'gl_journal_entries', 'gl_journal_lines',
        -- Billing
        'bil_invoices', 'bil_payments',
        -- AML
        'aml_kyc_profiles', 'aml_transaction_alerts', 'aml_cases', 'aml_str_filings',
        -- Regulatory
        'reg_report_runs', 'reg_submissions',
        -- Approval
        'core_approval_requests'
    ];
BEGIN
    FOREACH tbl IN ARRAY critical_tables
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_audit
             AFTER INSERT OR UPDATE OR DELETE ON %I
             FOR EACH ROW EXECUTE FUNCTION fn_audit_log_trigger()',
            tbl, tbl
        );
    END LOOP;
END $$;

-- ============================================================
-- 3. GL journal entry balance check trigger
-- ============================================================
CREATE OR REPLACE FUNCTION fn_gl_journal_balance_check()
RETURNS TRIGGER AS $$
DECLARE
    total_debits  NUMERIC(18,4);
    total_credits NUMERIC(18,4);
BEGIN
    IF NEW.status = 'posted' AND (OLD.status IS NULL OR OLD.status != 'posted') THEN
        SELECT COALESCE(SUM(debit_amount), 0), COALESCE(SUM(credit_amount), 0)
        INTO total_debits, total_credits
        FROM gl_journal_lines
        WHERE journal_entry_id = NEW.id;

        IF total_debits != total_credits THEN
            RAISE EXCEPTION 'Journal entry % cannot be posted: debits (%) != credits (%)',
                NEW.entry_number, total_debits, total_credits;
        END IF;

        IF total_debits = 0 THEN
            RAISE EXCEPTION 'Journal entry % cannot be posted: no lines',
                NEW.entry_number;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_gl_journal_entries_balance_check
    BEFORE UPDATE ON gl_journal_entries
    FOR EACH ROW EXECUTE FUNCTION fn_gl_journal_balance_check();

-- ============================================================
-- 4. Immutability rules for core_audit_log and cst_holding_movements
-- ============================================================
CREATE OR REPLACE FUNCTION fn_prevent_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Modifications to % are not allowed. This table is append-only.', TG_TABLE_NAME;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_core_audit_log_immutable
    BEFORE UPDATE OR DELETE ON core_audit_log
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_modification();

CREATE TRIGGER trg_cst_holding_movements_immutable
    BEFORE UPDATE OR DELETE ON cst_holding_movements
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_modification();

COMMIT;
