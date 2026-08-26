-- Resets transactional data and seeds a small, realistic history.
--
-- IMPORTANT: run this, then app/server/demo-nav-history.mjs, as the LAST steps
-- before a demo. The test suite writes NAV runs against its own valuation dates
-- (2026-08-27, 08-29, 08-31, 09-01) into the same database, and those rows show
-- up in the valuation list alongside the demo history. Running the tests after
-- this reset puts them back.
--
-- Reference data (users, roles, scopes, AMCs, trustees, funds, fund clients,
-- custody accounts, securities) is preserved. Everything the golden path
-- produces is cleared, so a rehearsal or a demo starts from a known state.
--
-- Child tables first: reg_trustee_reports pins a published NAV with
-- ON DELETE RESTRICT, and holdings are derived from an immutable movement
-- ledger, so order matters.

DELETE FROM reg_submissions;
DELETE FROM reg_report_validation_errors;
DELETE FROM reg_trustee_reports;
DELETE FROM reg_report_runs;

DELETE FROM fund_nav_line_items;
DELETE FROM fund_nav_calculations;

DELETE FROM fund_unit_certificates;
DELETE FROM fund_unit_transactions;
DELETE FROM aml_kyc_profiles WHERE unit_holder_id IS NOT NULL;
DELETE FROM fund_unit_holders;

DELETE FROM cst_asset_submission_lines;
DELETE FROM cst_asset_submissions;
DELETE FROM cst_holding_movements;
DELETE FROM cst_holdings;
DELETE FROM mkt_price_snapshots;

-- ---------------------------------------------------------------------------
-- Opening positions for the UCB fund, so the registry is not empty on arrival.
-- Posted through the movement ledger, which fn_holdings_sync folds into
-- cst_holdings exactly as a verified submission would.
-- ---------------------------------------------------------------------------
INSERT INTO cst_holding_movements
  (custody_account_id, asset_id, movement_type, quantity,
   reference_type, narration, movement_date, posted_by)
SELECT f.custody_account_id, a.id, 'receipt', v.qty,
       'opening_balance', 'Opening position at onboarding', DATE '2026-08-01',
       (SELECT id FROM core_users WHERE username = 'cust.ops')
FROM (VALUES
  ('UCBBGF', 'GP',         180000, 312.50),
  ('UCBBGF', 'SQURPHARMA', 140000, 201.75),
  ('UCBBGF', 'BRACBANK',   400000,  53.20),
  ('EKFUF',  'GP',          90000, 315.00),
  ('EKFUF',  'BATBC',       12000, 396.40),
  ('EDGBEF', 'SQURPHARMA', 210000, 199.10),
  ('PFFMF',  'BRACBANK',   150000,  55.80)
) AS v(fund_code, ticker, qty, cost)
JOIN fund_funds f ON f.fund_code = v.fund_code
JOIN cst_assets a ON a.ticker = v.ticker;

UPDATE cst_holdings h
SET average_cost = v.cost
FROM (VALUES
  ('UCBBGF', 'GP', 312.50), ('UCBBGF', 'SQURPHARMA', 201.75), ('UCBBGF', 'BRACBANK', 53.20),
  ('EKFUF', 'GP', 315.00), ('EKFUF', 'BATBC', 396.40),
  ('EDGBEF', 'SQURPHARMA', 199.10), ('PFFMF', 'BRACBANK', 55.80)
) AS v(fund_code, ticker, cost)
JOIN fund_funds f ON f.fund_code = v.fund_code
JOIN cst_assets a ON a.ticker = v.ticker
WHERE h.custody_account_id = f.custody_account_id AND h.asset_id = a.id;

-- ---------------------------------------------------------------------------
-- Unit holders with names a reviewer can read.
-- ---------------------------------------------------------------------------
INSERT INTO fund_unit_holders
  (fund_id, holder_name, holder_type, tax_id, registry_type, status, cdbl_bo_id)
SELECT f.id, v.holder_name, v.holder_type, v.tax_id, v.registry_type, 'active',
       CASE WHEN v.registry_type = 'demat_bo'
            THEN '1204' || LPAD((ROW_NUMBER() OVER (ORDER BY v.tax_id) + 100)::text, 12, '0')
            END
FROM (VALUES
  ('UCBBGF', 'Rahima Begum',                    'individual',    'TIN-4471902', 'demat_bo'),
  ('UCBBGF', 'Mahbub Alam Chowdhury',           'individual',    'TIN-4471903', 'demat_bo'),
  ('UCBBGF', 'Delta Life Insurance Company',    'institutional', 'TIN-9920114', 'demat_bo'),
  ('UCBBGF', 'Shirin Akter',                    'individual',    'TIN-4471904', 'e_certificate'),
  ('UCBBGF', 'Kamrul Hasan Bhuiyan',            'individual',    'TIN-4471905', 'e_certificate'),
  ('EKFUF',  'Nasreen Sultana',                 'individual',    'TIN-5510221', 'demat_bo'),
  ('EKFUF',  'Eastern Bank Employees Fund',     'institutional', 'TIN-9920115', 'demat_bo'),
  ('EDGBEF', 'Tanjila Rahman',                  'individual',    'TIN-6630447', 'demat_bo'),
  ('PFFMF',  'Golam Mostafa',                   'individual',    'TIN-7740882', 'demat_bo')
) AS v(fund_code, holder_name, holder_type, tax_id, registry_type)
JOIN fund_funds f ON f.fund_code = v.fund_code;

INSERT INTO aml_kyc_profiles (unit_holder_id, kyc_status, risk_rating, verification_method, verified_at)
SELECT id,
       -- One holder is deliberately left pending so the KYC gate has something
       -- to refuse during the demo.
       CASE WHEN holder_name = 'Golam Mostafa' THEN 'pending' ELSE 'verified' END,
       CASE WHEN holder_type = 'institutional' THEN 'high' ELSE 'low' END,
       'manual',
       CASE WHEN holder_name = 'Golam Mostafa' THEN NULL ELSE NOW() END
FROM fund_unit_holders;

-- Opening units. Written directly with status executed so the V020 trigger
-- moves units_held, and the V024 KYC gate is exercised on the way in.
INSERT INTO fund_unit_transactions
  (fund_id, unit_holder_id, transaction_type, units, price_per_unit, amount,
   transaction_date, status)
SELECT h.fund_id, h.id, 'subscription', v.units, 10.00, v.units * 10.00,
       DATE '2026-08-01', 'executed'
FROM (VALUES
  ('TIN-4471902', 250000), ('TIN-4471903', 180000), ('TIN-9920114', 1200000),
  ('TIN-4471904',  95000), ('TIN-4471905',  60000),
  ('TIN-5510221', 140000), ('TIN-9920115', 900000),
  ('TIN-6630447', 320000)
) AS v(tax_id, units)
JOIN fund_unit_holders h ON h.tax_id = v.tax_id;

-- Certificates for the two non-BO holders, with contiguous distinctive ranges.
INSERT INTO fund_unit_certificates
  (unit_holder_id, certificate_number, folio_number,
   distinctive_from, distinctive_to, units, status, issued_by)
SELECT h.id,
       'CERT-' || h.fund_id || '-' || h.id,
       'FOLIO-' || h.tax_id,
       v.dfrom, v.dto, h.units_held, 'active',
       (SELECT id FROM core_users WHERE username = 'cust.ops')
FROM (VALUES
  ('TIN-4471904', 1,     95000),
  ('TIN-4471905', 95001, 155000)
) AS v(tax_id, dfrom, dto)
JOIN fund_unit_holders h ON h.tax_id = v.tax_id;
