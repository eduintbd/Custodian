-- Test: Key indexes exist
DO $$
BEGIN
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_core_audit_log_table_record'
  )), 'idx_core_audit_log_table_record should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_core_audit_log_performed_at'
  )), 'idx_core_audit_log_performed_at should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_cst_holding_movements_account_asset_date'
  )), 'idx_cst_holding_movements_account_asset_date should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_stl_settlement_instructions_date_status'
  )), 'idx_stl_settlement_instructions_date_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_gl_journal_lines_account_id'
  )), 'idx_gl_journal_lines_account_id should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_gl_journal_entries_date_status'
  )), 'idx_gl_journal_entries_date_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_rec_breaks_status'
  )), 'idx_rec_breaks_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_reg_filing_calendar_due_date_status'
  )), 'idx_reg_filing_calendar_due_date_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_aml_transaction_alerts_client_status'
  )), 'idx_aml_transaction_alerts_client_status should exist';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_aml_cases_status_assigned'
  )), 'idx_aml_cases_status_assigned should exist';

  RAISE NOTICE 'All index tests passed.';
END $$;
