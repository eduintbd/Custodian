-- V015: Performance Indexes
-- Dependencies: All table migrations (V001-V013)

BEGIN;

-- Core
CREATE INDEX idx_core_audit_log_table_record ON core_audit_log (table_name, record_id);
CREATE INDEX idx_core_audit_log_performed_at ON core_audit_log (performed_at);
CREATE INDEX idx_core_audit_log_performed_by ON core_audit_log (performed_by);

-- Custody
CREATE INDEX idx_cst_holding_movements_account_asset_date
    ON cst_holding_movements (custody_account_id, asset_id, movement_date);

-- Settlement
CREATE INDEX idx_stl_settlement_instructions_date_status
    ON stl_settlement_instructions (settlement_date, status);
CREATE INDEX idx_stl_contract_notes_broker_status
    ON stl_contract_notes (broker_id, status);

-- Corporate Actions
CREATE INDEX idx_ca_events_asset_record_date ON ca_events (asset_id, record_date);

-- Fund
-- (fund_id, nav_date) is already covered by the UNIQUE constraint on fund_nav_calculations

-- General Ledger
CREATE INDEX idx_gl_journal_lines_account_id ON gl_journal_lines (account_id);
CREATE INDEX idx_gl_journal_entries_date_status ON gl_journal_entries (entry_date, status);

-- Reconciliation
CREATE INDEX idx_rec_breaks_status ON rec_breaks (status, recon_run_id);

-- Regulatory Reporting
CREATE INDEX idx_reg_filing_calendar_due_date_status ON reg_filing_calendar (due_date, status);

-- AML/KYC
CREATE INDEX idx_aml_transaction_alerts_client_status
    ON aml_transaction_alerts (client_id, status);
CREATE INDEX idx_aml_cases_status_assigned ON aml_cases (status, assigned_to);

-- HR
-- (employee_id, attendance_date) is already covered by the UNIQUE constraint on hr_attendance

COMMIT;
