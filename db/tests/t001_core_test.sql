-- Test: Core tables exist with correct structure
DO $$
BEGIN
  -- Table existence checks
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_users')),
    'core_users table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_roles')),
    'core_roles table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_permissions')),
    'core_permissions table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_role_permissions')),
    'core_role_permissions table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_user_roles')),
    'core_user_roles table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_audit_log')),
    'core_audit_log table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_approval_requests')),
    'core_approval_requests table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_notifications')),
    'core_notifications table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'core_settings')),
    'core_settings table should exist';

  -- Unique constraint checks
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'core_users' AND constraint_type = 'UNIQUE'
  )), 'core_users should have unique constraints';

  -- Column type checks for audit_log JSONB
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'core_audit_log' AND column_name = 'old_data'),
    'core_audit_log.old_data should be JSONB';
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'core_audit_log' AND column_name = 'new_data'),
    'core_audit_log.new_data should be JSONB';

  -- Check constraint on audit_log.action
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints cc
    JOIN information_schema.constraint_column_usage ccu ON cc.constraint_name = ccu.constraint_name
    WHERE ccu.table_name = 'core_audit_log' AND ccu.column_name = 'action'
  )), 'core_audit_log.action should have a CHECK constraint';

  -- Check constraint on approval_requests.status
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.check_constraints cc
    JOIN information_schema.constraint_column_usage ccu ON cc.constraint_name = ccu.constraint_name
    WHERE ccu.table_name = 'core_approval_requests' AND ccu.column_name = 'status'
  )), 'core_approval_requests.status should have a CHECK constraint';

  -- Composite PK on core_role_permissions
  ASSERT (SELECT COUNT(*) = 2 FROM information_schema.key_column_usage
    WHERE table_name = 'core_role_permissions' AND constraint_name LIKE '%pkey%'),
    'core_role_permissions should have a composite PK of 2 columns';

  -- Composite PK on core_user_roles
  ASSERT (SELECT COUNT(*) = 2 FROM information_schema.key_column_usage
    WHERE table_name = 'core_user_roles' AND constraint_name LIKE '%pkey%'),
    'core_user_roles should have a composite PK of 2 columns';

  RAISE NOTICE 'All core table tests passed.';
END $$;
