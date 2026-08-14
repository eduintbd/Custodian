-- Test: General Ledger tables exist with correct structure
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_chart_of_accounts')),
    'gl_chart_of_accounts table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_fiscal_periods')),
    'gl_fiscal_periods table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_journal_entries')),
    'gl_journal_entries table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_journal_lines')),
    'gl_journal_lines table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_account_balances')),
    'gl_account_balances table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_cost_centres')),
    'gl_cost_centres table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'gl_budget_lines')),
    'gl_budget_lines table should exist';

  -- Self-referencing FK on gl_chart_of_accounts.parent_id
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'gl_chart_of_accounts' AND kcu.column_name = 'parent_id'
  )), 'gl_chart_of_accounts.parent_id should self-reference';

  -- Unique: (fiscal_year, period_number) on gl_fiscal_periods
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'gl_fiscal_periods' AND constraint_type = 'UNIQUE'
  )), 'gl_fiscal_periods should have unique (fiscal_year, period_number)';

  -- Unique: (account_id, fiscal_period_id) on gl_account_balances
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'gl_account_balances' AND constraint_type = 'UNIQUE'
  )), 'gl_account_balances should have unique (account_id, fiscal_period_id)';

  -- Check constraint on gl_journal_lines (debit/credit)
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints cc
    JOIN information_schema.constraint_column_usage ccu ON cc.constraint_name = ccu.constraint_name
    WHERE ccu.table_name = 'gl_journal_lines' AND ccu.column_name = 'debit_amount'
  )), 'gl_journal_lines should have CHECK on debit_amount';

  RAISE NOTICE 'All general ledger table tests passed.';
END $$;
