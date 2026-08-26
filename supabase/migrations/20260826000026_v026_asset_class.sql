-- V026: Asset class on the instrument master
-- Dependencies: V004 (cst_assets)
--
-- asset_type already distinguishes bond from tbill from sukuk, but not who
-- issued it. A NAV breakdown and a trustee report both need government
-- securities separated from corporate paper, and that cannot be derived from
-- asset_type: a sukuk may be sovereign (Bangladesh Govt Investment Sukuk) or
-- corporate (a green sukuk), and both are asset_type = 'sukuk'.

BEGIN;

ALTER TABLE cst_assets
    ADD COLUMN asset_class VARCHAR(30)
        CHECK (asset_class IN ('equity', 'govt_security', 'corporate_bond', 'mutual_fund', 'other'));

-- Backfill the existing rows. Anything issued by the sovereign is a government
-- security regardless of its instrument type.
UPDATE cst_assets SET asset_class = CASE
    WHEN asset_type = 'equity'  THEN 'equity'
    WHEN asset_type = 'mf_unit' THEN 'mutual_fund'
    WHEN issuer_name ILIKE '%government%' OR ticker LIKE 'TB%' OR ticker LIKE 'BGTB%'
         THEN 'govt_security'
    WHEN asset_type IN ('bond', 'sukuk') THEN 'corporate_bond'
    ELSE 'other'
END
WHERE asset_class IS NULL;

ALTER TABLE cst_assets ALTER COLUMN asset_class SET NOT NULL;

CREATE INDEX idx_cst_assets_class ON cst_assets (asset_class);

COMMENT ON COLUMN cst_assets.asset_class IS
    'Issuer-based classification for NAV breakdown and trustee reporting. '
    'Distinct from asset_type, which describes the instrument.';

COMMIT;
