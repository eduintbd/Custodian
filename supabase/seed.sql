-- Demo cast seed. Idempotent.
-- Funds organised asset-manager-wise: four AMCs, one fund each, two trustees.

INSERT INTO fund_amcs (name, is_active) VALUES
  ('UCB Asset Management', TRUE),
  ('Ekush Asset Management', TRUE),
  ('Edge Asset Management', TRUE),
  ('Prime Finance Asset Management', TRUE);

INSERT INTO fund_trustees (name, is_active) VALUES
  ('Sandhani Life Insurance', TRUE),
  ('BGIC', TRUE);

INSERT INTO reg_regulators (code, name, regulator_type) VALUES
  ('bsec', 'Bangladesh Securities and Exchange Commission', 'regulator'),
  ('sandhani', 'Sandhani Life Insurance', 'trustee'),
  ('bgic', 'BGIC', 'trustee');

INSERT INTO fund_funds (fund_name, fund_code, fund_type, amc_id, trustee_id, inception_date, status)
SELECT v.fund_name, v.fund_code, 'open_end', a.id, t.id, DATE '2024-01-01', 'active'
FROM (VALUES
  ('UCB Balanced Growth Fund',        'UCBBGF', 'UCB Asset Management',            'Sandhani Life Insurance'),
  ('Ekush First Unit Fund',           'EKFUF',  'Ekush Asset Management',          'Sandhani Life Insurance'),
  ('Edge Bangladesh Equity Fund',     'EDGBEF', 'Edge Asset Management',           'BGIC'),
  ('Prime Finance First Mutual Fund', 'PFFMF',  'Prime Finance Asset Management',  'BGIC')
) AS v(fund_name, fund_code, amc_name, trustee_name)
JOIN fund_amcs a     ON a.name = v.amc_name
JOIN fund_trustees t ON t.name = v.trustee_name;

INSERT INTO cst_assets (isin, ticker, asset_name, asset_type, market_id, is_active) VALUES
  ('BD0272GP0006', 'GP',         'Grameenphone Ltd',              'equity', 'DSE', TRUE),
  ('BD0361SQ0000', 'SQURPHARMA', 'Square Pharmaceuticals PLC',    'equity', 'DSE', TRUE),
  ('BD0181BR0007', 'BRACBANK',   'BRAC Bank PLC',                 'equity', 'DSE', TRUE),
  ('BD0441BT0002', 'BATBC',      'British American Tobacco BD',   'equity', 'DSE', TRUE),
  ('BD0921TB0015', 'TB10Y',      '10-Year Treasury Bond',         'bond',   'DSE', TRUE);

-- One custody account per fund, so positions have somewhere to live.
INSERT INTO cst_clients (client_code, name, client_type, status, onboarded_at)
SELECT 'CL-'||fund_code, fund_name, 'fund', 'active', NOW() FROM fund_funds;

INSERT INTO cst_custody_accounts
  (client_id, account_number, account_type, cdbl_bo_id, status, opened_at, holding_form)
SELECT c.id, 'AC-'||f.fund_code, 'beneficial_owner',
       '1204'||LPAD(f.id::text, 12, '0'), 'active', NOW(), 'dematerialised'
FROM fund_funds f JOIN cst_clients c ON c.client_code = 'CL-'||f.fund_code;

UPDATE fund_funds f SET custody_account_id = acc.id
FROM cst_custody_accounts acc WHERE acc.account_number = 'AC-'||f.fund_code;

INSERT INTO core_roles (name, description) VALUES
  ('asset_manager',      'Submits holdings statements for their own AMC'),
  ('custodian_ops',      'Verifies assets, captures prices, drafts NAV'),
  ('custodian_manager',  'Approves and publishes NAV'),
  ('compliance_officer', 'Generates trustee and regulatory filings'),
  ('trustee',            'Read-only access to their own funds');

INSERT INTO core_users (username, email, password_hash, is_active) VALUES
  ('ucb.amc',    'amc@ucbamc.test',       '$2a$10$KqkaE0zqRC4XaxT303ll7.tgAptQP8Rxk9F62F7tTIaQX7q4syN/W', TRUE),
  ('edge.amc',   'amc@edgeamc.test',      '$2a$10$KqkaE0zqRC4XaxT303ll7.tgAptQP8Rxk9F62F7tTIaQX7q4syN/W', TRUE),
  ('cust.ops',   'ops@bracbank.test',     '$2a$10$KqkaE0zqRC4XaxT303ll7.tgAptQP8Rxk9F62F7tTIaQX7q4syN/W', TRUE),
  ('cust.mgr',   'mgr@bracbank.test',     '$2a$10$KqkaE0zqRC4XaxT303ll7.tgAptQP8Rxk9F62F7tTIaQX7q4syN/W', TRUE),
  ('compliance', 'comp@bracbank.test',    '$2a$10$KqkaE0zqRC4XaxT303ll7.tgAptQP8Rxk9F62F7tTIaQX7q4syN/W', TRUE),
  ('trustee.sl', 'trustee@sandhani.test', '$2a$10$KqkaE0zqRC4XaxT303ll7.tgAptQP8Rxk9F62F7tTIaQX7q4syN/W', TRUE);

INSERT INTO core_user_roles (user_id, role_id)
SELECT u.id, r.id FROM core_users u JOIN core_roles r ON r.name = CASE u.username
  WHEN 'ucb.amc' THEN 'asset_manager'      WHEN 'edge.amc'   THEN 'asset_manager'
  WHEN 'cust.ops' THEN 'custodian_ops'     WHEN 'cust.mgr'   THEN 'custodian_manager'
  WHEN 'compliance' THEN 'compliance_officer' WHEN 'trustee.sl' THEN 'trustee' END;

INSERT INTO core_user_scopes (user_id, scope_type, entity_id)
SELECT u.id, 'amc', a.id FROM core_users u
JOIN fund_amcs a ON a.name = CASE u.username
  WHEN 'ucb.amc' THEN 'UCB Asset Management' WHEN 'edge.amc' THEN 'Edge Asset Management' END
WHERE u.username IN ('ucb.amc', 'edge.amc');

INSERT INTO core_user_scopes (user_id, scope_type, entity_id)
SELECT id, 'custodian', NULL FROM core_users
WHERE username IN ('cust.ops', 'cust.mgr', 'compliance');

INSERT INTO core_user_scopes (user_id, scope_type, entity_id)
SELECT u.id, 'trustee', t.id FROM core_users u
JOIN fund_trustees t ON t.name = 'Sandhani Life Insurance'
WHERE u.username = 'trustee.sl';
