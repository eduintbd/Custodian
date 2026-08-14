-- Seed: Reference data for initial system setup
-- Run after all migrations. Idempotent (uses ON CONFLICT DO NOTHING).

BEGIN;

-- Default retention policies (7 years per Rule 14(3))
INSERT INTO doc_retention_policies (document_type, retention_years, action_on_expiry) VALUES
    ('agreement', 7, 'review'),
    ('kyc', 7, 'review'),
    ('correspondence', 7, 'archive'),
    ('report', 7, 'archive'),
    ('contract_note', 7, 'archive'),
    ('regulatory_filing', 10, 'archive')
ON CONFLICT (document_type) DO NOTHING;

-- Default leave types
INSERT INTO hr_leave_types (leave_name, max_days_per_year, is_paid) VALUES
    ('annual', 15, TRUE),
    ('sick', 14, TRUE),
    ('casual', 10, TRUE),
    ('maternity', 112, TRUE)
ON CONFLICT (leave_name) DO NOTHING;

-- Default system settings
INSERT INTO core_settings (key, value, description) VALUES
    ('settlement.default_cycle', 'T2', 'Default settlement cycle type'),
    ('report.due_day', '10', 'Day of month BSEC reports are due'),
    ('retention.default_years', '7', 'Default document retention period in years'),
    ('system.timezone', 'Asia/Dhaka', 'System timezone')
ON CONFLICT (key) DO NOTHING;

COMMIT;
