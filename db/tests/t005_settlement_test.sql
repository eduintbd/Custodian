-- Test: Settlement & Clearing tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_brokers')),
    'stl_brokers should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_settlement_instructions')),
    'stl_settlement_instructions should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_contract_notes')),
    'stl_contract_notes should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_settlement_batches')),
    'stl_settlement_batches should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_batch_items')),
    'stl_batch_items should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_failed_trades')),
    'stl_failed_trades should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'stl_pre_settlement_checks')),
    'stl_pre_settlement_checks should exist';

  -- FK: stl_settlement_instructions.custody_account_id → cst_custody_accounts
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'stl_settlement_instructions' AND kcu.column_name = 'custody_account_id'
  )), 'stl_settlement_instructions.custody_account_id should FK to cst_custody_accounts';

  -- FK: stl_contract_notes.matched_instruction_id → stl_settlement_instructions
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'stl_contract_notes' AND kcu.column_name = 'matched_instruction_id'
  )), 'stl_contract_notes.matched_instruction_id should FK to stl_settlement_instructions';

  RAISE NOTICE 'All settlement table tests passed.';
END $$;
