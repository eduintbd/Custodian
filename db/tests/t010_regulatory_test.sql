-- Test: Regulatory Reporting tables
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_report_templates')),
    'reg_report_templates should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_filing_calendar')),
    'reg_filing_calendar should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_report_runs')),
    'reg_report_runs should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_report_validation_errors')),
    'reg_report_validation_errors should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reg_submissions')),
    'reg_submissions should exist';

  -- JSONB: reg_report_templates.template_config
  ASSERT (SELECT data_type = 'jsonb' FROM information_schema.columns
    WHERE table_name = 'reg_report_templates' AND column_name = 'template_config'),
    'reg_report_templates.template_config should be JSONB';

  -- FK: reg_submissions.document_id → doc_documents
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'reg_submissions' AND kcu.column_name = 'document_id'
  )), 'reg_submissions.document_id should FK to doc_documents';

  RAISE NOTICE 'All regulatory reporting table tests passed.';
END $$;
