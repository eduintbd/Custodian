-- Test: Triggers exist
DO $$
BEGIN
  -- Audit log trigger function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_audit_log_trigger' AND routine_type = 'FUNCTION'
  )), 'fn_audit_log_trigger function should exist';

  -- GL balance check function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_gl_journal_balance_check' AND routine_type = 'FUNCTION'
  )), 'fn_gl_journal_balance_check function should exist';

  -- updated_at trigger function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_set_updated_at' AND routine_type = 'FUNCTION'
  )), 'fn_set_updated_at function should exist';

  -- Verify audit triggers are attached to critical tables
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'cst_holdings' AND trigger_name LIKE '%audit%'
  )), 'cst_holdings should have an audit trigger';

  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'stl_settlement_instructions' AND trigger_name LIKE '%audit%'
  )), 'stl_settlement_instructions should have an audit trigger';

  -- Verify updated_at triggers exist on key tables
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'core_users' AND trigger_name LIKE '%updated_at%'
  )), 'core_users should have an updated_at trigger';

  -- Verify immutability: audit_log has no update/delete triggers allowing modification
  -- (We test by ensuring no UPDATE trigger exists on core_audit_log)
  ASSERT (NOT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'core_audit_log' AND event_manipulation = 'UPDATE'
  )), 'core_audit_log should not have UPDATE triggers';

  RAISE NOTICE 'All trigger tests passed.';
END $$;
