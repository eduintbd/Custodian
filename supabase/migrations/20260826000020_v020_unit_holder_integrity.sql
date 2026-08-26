-- V020: Unit holder identity links and balance sync
-- Dependencies: V007 (fund_unit_holders, fund_unit_transactions),
--               V004 (cst_clients, cst_custody_accounts), V011 (aml_kyc_profiles)
--
-- fund_unit_holders was an island: a free-text name and tax_id with no link to
-- a client or a KYC profile, and a units_held column that nothing maintained.
-- Both are fixed here so the KYC gate is enforceable and balances are real.

BEGIN;

ALTER TABLE fund_unit_holders
    ADD COLUMN client_id       BIGINT REFERENCES cst_clients(id) ON DELETE RESTRICT,
    ADD COLUMN kyc_profile_id  BIGINT REFERENCES aml_kyc_profiles(id) ON DELETE RESTRICT,
    ADD COLUMN bo_account_id   BIGINT REFERENCES cst_custody_accounts(id) ON DELETE RESTRICT;

CREATE INDEX idx_fund_unit_holders_client ON fund_unit_holders (client_id);

-- Mirrors fn_holdings_sync (V014) for the unit register.
CREATE OR REPLACE FUNCTION fn_unit_holder_balance_sync()
RETURNS TRIGGER AS $$
DECLARE
    delta NUMERIC(18,4);
BEGIN
    -- Only executed transactions move the register.
    IF NEW.status <> 'executed' THEN
        RETURN NEW;
    END IF;

    -- Already applied on a previous transition; do not double count.
    IF TG_OP = 'UPDATE' AND OLD.status = 'executed' THEN
        RETURN NEW;
    END IF;

    IF NEW.transaction_type = 'subscription' THEN
        delta := NEW.units;
    ELSIF NEW.transaction_type = 'redemption' THEN
        delta := -NEW.units;
    ELSE
        delta := 0;  -- switches net to zero within a fund
    END IF;

    UPDATE fund_unit_holders
    SET units_held = units_held + delta
    WHERE id = NEW.unit_holder_id;

    IF (SELECT units_held FROM fund_unit_holders WHERE id = NEW.unit_holder_id) < 0 THEN
        RAISE EXCEPTION 'unit holder % would hold negative units', NEW.unit_holder_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fund_unit_transactions_balance
    AFTER INSERT OR UPDATE ON fund_unit_transactions
    FOR EACH ROW EXECUTE FUNCTION fn_unit_holder_balance_sync();

-- KYC gate: a subscription cannot execute against an unverified profile.
CREATE OR REPLACE FUNCTION fn_enforce_kyc_before_unitisation()
RETURNS TRIGGER AS $$
DECLARE
    kyc VARCHAR(20);
BEGIN
    IF NEW.transaction_type = 'subscription' AND NEW.status = 'executed' THEN
        SELECT p.kyc_status INTO kyc
        FROM fund_unit_holders h
        LEFT JOIN aml_kyc_profiles p ON p.id = h.kyc_profile_id
        WHERE h.id = NEW.unit_holder_id;

        IF kyc IS NULL OR kyc <> 'verified' THEN
            RAISE EXCEPTION
                'subscription blocked: unit holder % has KYC status %',
                NEW.unit_holder_id, COALESCE(kyc, 'no profile');
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- BEFORE, so a blocked subscription never reaches the balance trigger.
CREATE TRIGGER trg_fund_unit_transactions_kyc
    BEFORE INSERT OR UPDATE ON fund_unit_transactions
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_kyc_before_unitisation();

COMMIT;
