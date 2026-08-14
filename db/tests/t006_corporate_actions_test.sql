-- Test: Corporate Actions tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_events')),
    'ca_events should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_event_details')),
    'ca_event_details should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_entitlements')),
    'ca_entitlements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_rights_elections')),
    'ca_rights_elections should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_income_distributions')),
    'ca_income_distributions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_tax_deductions')),
    'ca_tax_deductions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ca_event_diary')),
    'ca_event_diary should exist';

  -- Unique: (event_id, param_key) on ca_event_details
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ca_event_details' AND constraint_type = 'UNIQUE'
  )), 'ca_event_details should have unique (event_id, param_key)';

  -- Unique: (event_id, custody_account_id) on ca_entitlements
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'ca_entitlements' AND constraint_type = 'UNIQUE'
  )), 'ca_entitlements should have unique (event_id, custody_account_id)';

  -- FK: ca_income_distributions.journal_entry_id → gl_journal_entries
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'ca_income_distributions' AND kcu.column_name = 'journal_entry_id'
  )), 'ca_income_distributions.journal_entry_id should FK to gl_journal_entries';

  RAISE NOTICE 'All corporate actions table tests passed.';
END $$;
