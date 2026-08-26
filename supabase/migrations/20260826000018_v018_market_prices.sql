-- V018: Market price snapshots
-- Dependencies: V004 (cst_assets, cst_holdings), V001 (core_users)
--
-- The dse-portal source holds latest close only. A NAV must be reproducible
-- from data we own, so prices are snapshotted against a valuation date at
-- capture time rather than queried live during valuation.

BEGIN;

CREATE TABLE mkt_price_snapshots (
    id              BIGSERIAL       PRIMARY KEY,
    valuation_date  DATE            NOT NULL,
    asset_id        BIGINT          NOT NULL REFERENCES cst_assets(id) ON DELETE RESTRICT,
    close_price     NUMERIC(18,6)   NOT NULL,
    source          VARCHAR(30)     NOT NULL
                                    CHECK (source IN ('dse_portal', 'manual', 'seed')),
    captured_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    captured_by     BIGINT          REFERENCES core_users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (valuation_date, asset_id),
    CONSTRAINT chk_mkt_price_positive CHECK (close_price > 0)
);

CREATE INDEX idx_mkt_price_snapshots_date ON mkt_price_snapshots (valuation_date);

-- Market value alongside the existing cost basis, written by the valuation run.
ALTER TABLE cst_holdings
    ADD COLUMN market_value    NUMERIC(18,4),
    ADD COLUMN valuation_date  DATE;

COMMIT;
