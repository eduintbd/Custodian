-- Test: Client Portal tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_users')),
    'portal_users should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_sessions')),
    'portal_sessions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_instructions')),
    'portal_instructions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_statement_requests')),
    'portal_statement_requests should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_fpi_accounts')),
    'portal_fpi_accounts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'portal_remittances')),
    'portal_remittances should exist';

  -- FK: portal_users.client_id → cst_clients
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'portal_users' AND kcu.column_name = 'client_id'
  )), 'portal_users.client_id should FK to cst_clients';

  -- JSONB: portal_instructions.payload
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'portal_instructions' AND column_name = 'payload'),
    'portal_instructions.payload should be JSONB';

  RAISE NOTICE 'All client portal table tests passed.';
END $$;
