-- Test: Billing & Fees tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_fee_schedules')),
    'bil_fee_schedules should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_fee_tiers')),
    'bil_fee_tiers should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_client_fee_assignments')),
    'bil_client_fee_assignments should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_invoices')),
    'bil_invoices should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_invoice_lines')),
    'bil_invoice_lines should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_payments')),
    'bil_payments should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bil_accruals')),
    'bil_accruals should exist';

  -- FK: bil_invoices.client_id → cst_clients
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'bil_invoices' AND kcu.column_name = 'client_id'
  )), 'bil_invoices.client_id should FK to cst_clients';

  -- FK: bil_accruals.journal_entry_id → gl_journal_entries
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'bil_accruals' AND kcu.column_name = 'journal_entry_id'
  )), 'bil_accruals.journal_entry_id should FK to gl_journal_entries';

  -- Unique: bil_invoices.invoice_number
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'bil_invoices' AND kcu.column_name = 'invoice_number' AND tc.constraint_type = 'UNIQUE'
  )), 'bil_invoices.invoice_number should be unique';

  RAISE NOTICE 'All billing table tests passed.';
END $$;
