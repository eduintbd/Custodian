-- Test: Reconciliation Engine tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_matching_rules')),
    'rec_matching_rules should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_reconciliation_runs')),
    'rec_reconciliation_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_external_statements')),
    'rec_external_statements should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_external_statement_lines')),
    'rec_external_statement_lines should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_match_results')),
    'rec_match_results should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_breaks')),
    'rec_breaks should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'rec_break_comments')),
    'rec_break_comments should exist';

  -- JSONB columns
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'rec_matching_rules' AND column_name = 'match_fields'),
    'rec_matching_rules.match_fields should be JSONB';
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'rec_external_statement_lines' AND column_name = 'line_data'),
    'rec_external_statement_lines.line_data should be JSONB';

  RAISE NOTICE 'All reconciliation table tests passed.';
END $$;
