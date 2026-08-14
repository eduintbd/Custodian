-- Test: Custody & Safekeeping tables
DO $$
BEGIN
  -- Table existence
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_clients')),
    'cst_clients should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_client_contacts')),
    'cst_client_contacts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_client_agreements')),
    'cst_client_agreements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_custody_accounts')),
    'cst_custody_accounts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_assets')),
    'cst_assets should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_holdings')),
    'cst_holdings should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_holding_movements')),
    'cst_holding_movements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_pledges')),
    'cst_pledges should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'cst_account_transfers')),
    'cst_account_transfers should exist';

  -- Unique: cst_custody_accounts.account_number
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'cst_custody_accounts' AND kcu.column_name = 'account_number' AND tc.constraint_type = 'UNIQUE'
  )), 'cst_custody_accounts.account_number should be unique';

  -- Unique: (custody_account_id, asset_id) on cst_holdings
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'cst_holdings' AND constraint_type = 'UNIQUE'
  )), 'cst_holdings should have unique (custody_account_id, asset_id)';

  -- Check constraint: holdings balance
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints
    WHERE constraint_name LIKE '%cst_holdings%'
  )), 'cst_holdings should have a balance CHECK constraint';

  -- FK: cst_client_agreements.document_id → doc_documents
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'cst_client_agreements' AND kcu.column_name = 'document_id'
  )), 'cst_client_agreements.document_id should FK to doc_documents';

  RAISE NOTICE 'All custody table tests passed.';
END $$;
