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

  -- Holdings sync trigger function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_holdings_sync' AND routine_type = 'FUNCTION'
  )), 'fn_holdings_sync function should exist';

  -- Holdings sync trigger attached to cst_holding_movements
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'cst_holding_movements' AND trigger_name = 'trg_cst_holding_movements_sync'
  )), 'cst_holding_movements should have a holdings sync trigger';

  -- Leave balance update trigger function exists
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.routines
    WHERE routine_name = 'fn_leave_balance_update' AND routine_type = 'FUNCTION'
  )), 'fn_leave_balance_update function should exist';

  -- Leave balance update trigger attached to hr_leave_requests
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'hr_leave_requests' AND trigger_name = 'trg_hr_leave_requests_balance_update'
  )), 'hr_leave_requests should have a leave balance update trigger';

  -- Verify immutability: audit_log prevents modification
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.triggers
    WHERE event_object_table = 'core_audit_log' AND trigger_name = 'trg_core_audit_log_immutable'
  )), 'core_audit_log should have an immutability trigger';

  RAISE NOTICE 'All trigger tests passed.';
END $$;
