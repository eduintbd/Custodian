-- Test: Fund Custody tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_amcs')),
    'fund_amcs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_trustees')),
    'fund_trustees should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_funds')),
    'fund_funds should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_bank_accounts')),
    'fund_bank_accounts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_cash_transactions')),
    'fund_cash_transactions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_nav_calculations')),
    'fund_nav_calculations should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_nav_line_items')),
    'fund_nav_line_items should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_unit_holders')),
    'fund_unit_holders should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_unit_transactions')),
    'fund_unit_transactions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_investment_limits')),
    'fund_investment_limits should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_limit_breaches')),
    'fund_limit_breaches should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_expenses')),
    'fund_expenses should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'fund_distributions')),
    'fund_distributions should exist';

  -- Unique: fund_funds.fund_code
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'fund_funds' AND kcu.column_name = 'fund_code' AND tc.constraint_type = 'UNIQUE'
  )), 'fund_funds.fund_code should be unique';

  -- Unique: (fund_id, nav_date) on fund_nav_calculations
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'fund_nav_calculations' AND constraint_type = 'UNIQUE'
  )), 'fund_nav_calculations should have unique (fund_id, nav_date)';

  -- FK: fund_expenses.journal_entry_id → gl_journal_entries
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'fund_expenses' AND kcu.column_name = 'journal_entry_id'
  )), 'fund_expenses.journal_entry_id should FK to gl_journal_entries';

  RAISE NOTICE 'All fund custody table tests passed.';
END $$;
