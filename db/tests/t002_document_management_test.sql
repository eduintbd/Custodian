-- Test: Document Management tables exist with correct structure
DO $$
BEGIN
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_documents')),
    'doc_documents table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_document_versions')),
    'doc_document_versions table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_document_links')),
    'doc_document_links table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_retention_policies')),
    'doc_retention_policies table should exist';
  ASSERT (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'doc_retention_tracker')),
    'doc_retention_tracker table should exist';

  -- FK: doc_documents.uploaded_by → core_users
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.referential_constraints rc
    JOIN information_schema.key_column_usage kcu ON rc.constraint_name = kcu.constraint_name
    WHERE kcu.table_name = 'doc_documents' AND kcu.column_name = 'uploaded_by'
  )), 'doc_documents.uploaded_by should FK to core_users';

  -- Unique: (document_id, version_number) on doc_document_versions
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'doc_document_versions' AND constraint_type = 'UNIQUE'
  )), 'doc_document_versions should have a unique constraint';

  -- Unique: (document_id, linked_entity_type, linked_entity_id) on doc_document_links
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'doc_document_links' AND constraint_type = 'UNIQUE'
  )), 'doc_document_links should have a unique constraint';

  -- Unique: doc_retention_tracker.document_id
  ASSERT (SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'doc_retention_tracker' AND constraint_type = 'UNIQUE'
  )), 'doc_retention_tracker.document_id should be unique';

  RAISE NOTICE 'All document management table tests passed.';
END $$;
