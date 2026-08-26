-- V024: Mutual funds are the only custody clients
-- Dependencies: V004 (cst_clients), V011 (aml_kyc_profiles), V007 (fund_unit_holders)
--
-- The custodian's clients are the mutual funds it safekeeps for. Unit holders
-- are investors *in* those funds, not custody clients in their own right.
--
-- Previously a unit holder could only carry a KYC profile by first being
-- inserted into cst_clients, because aml_kyc_profiles.client_id was UNIQUE and
-- NOT NULL. That polluted the client master with retail investors. A KYC
-- profile may now hang off either a client or a unit holder, and exactly one
-- of the two must be set.

BEGIN;

ALTER TABLE aml_kyc_profiles
    ALTER COLUMN client_id DROP NOT NULL;

ALTER TABLE aml_kyc_profiles
    ADD COLUMN unit_holder_id BIGINT REFERENCES fund_unit_holders(id) ON DELETE RESTRICT;

ALTER TABLE aml_kyc_profiles
    ADD CONSTRAINT chk_aml_kyc_subject CHECK (
        (client_id IS NOT NULL AND unit_holder_id IS NULL) OR
        (client_id IS NULL AND unit_holder_id IS NOT NULL)
    );

CREATE UNIQUE INDEX idx_aml_kyc_unit_holder ON aml_kyc_profiles (unit_holder_id)
    WHERE unit_holder_id IS NOT NULL;

-- The client master is now funds only. Existing non-fund rows are demo
-- artefacts from earlier testing; remove their KYC profiles and unit holder
-- links before removing them.
UPDATE fund_unit_holders SET client_id = NULL, kyc_profile_id = NULL
 WHERE client_id IN (SELECT id FROM cst_clients WHERE client_type <> 'fund');

DELETE FROM aml_kyc_profiles
 WHERE client_id IN (SELECT id FROM cst_clients WHERE client_type <> 'fund');

DELETE FROM cst_clients WHERE client_type <> 'fund';

-- Enforce it going forward.
ALTER TABLE cst_clients DROP CONSTRAINT IF EXISTS cst_clients_client_type_check;
ALTER TABLE cst_clients ADD CONSTRAINT cst_clients_client_type_check
    CHECK (client_type = 'fund');

-- fund_unit_holders.client_id is retained but no longer used for investors;
-- KYC now resolves through aml_kyc_profiles.unit_holder_id.
COMMENT ON COLUMN fund_unit_holders.client_id IS
    'Deprecated by V024. Unit holders are investors, not custody clients.';

-- The V020 gate resolved KYC through fund_unit_holders.kyc_profile_id. That
-- path is deprecated, so the gate is redefined to look the profile up by
-- unit_holder_id. Without this the gate would silently stop blocking anything.
CREATE OR REPLACE FUNCTION fn_enforce_kyc_before_unitisation()
RETURNS TRIGGER AS $$
DECLARE
    kyc VARCHAR(20);
BEGIN
    IF NEW.transaction_type = 'subscription' AND NEW.status = 'executed' THEN
        SELECT p.kyc_status INTO kyc
        FROM aml_kyc_profiles p
        WHERE p.unit_holder_id = NEW.unit_holder_id;

        IF kyc IS NULL OR kyc <> 'verified' THEN
            RAISE EXCEPTION
                'subscription blocked: unit holder % has KYC status %',
                NEW.unit_holder_id, COALESCE(kyc, 'no profile');
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
