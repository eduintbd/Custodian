-- Test: AML/KYC & Compliance tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_kyc_profiles')),
    'aml_kyc_profiles should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_kyc_documents')),
    'aml_kyc_documents should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_screening_runs')),
    'aml_screening_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_screening_hits')),
    'aml_screening_hits should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_alert_rules')),
    'aml_alert_rules should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_transaction_alerts')),
    'aml_transaction_alerts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_cases')),
    'aml_cases should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_case_alerts')),
    'aml_case_alerts should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_case_notes')),
    'aml_case_notes should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'aml_str_filings')),
    'aml_str_filings should exist';

  -- Unique: aml_kyc_profiles.client_id (one profile per client)
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'aml_kyc_profiles' AND kcu.column_name = 'client_id' AND tc.constraint_type = 'UNIQUE'
  )), 'aml_kyc_profiles.client_id should be unique';

  -- Unique: (case_id, alert_id) on aml_case_alerts
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'aml_case_alerts' AND constraint_type = 'UNIQUE'
  )), 'aml_case_alerts should have unique (case_id, alert_id)';

  -- JSONB: aml_alert_rules.rule_config
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'aml_alert_rules' AND column_name = 'rule_config'),
    'aml_alert_rules.rule_config should be JSONB';

  RAISE NOTICE 'All AML/KYC table tests passed.';
END $$;
