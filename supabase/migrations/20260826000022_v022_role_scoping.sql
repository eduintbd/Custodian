-- V022: User scoping and custodian/trustee separation
-- Dependencies: V001 (core_users), V007 (fund_amcs, fund_trustees, fund_funds)
--
-- BSEC (Mutual Fund) Rules 2025, gazetted 12 Nov 2025, require structural
-- separation of custodian and trustee for the same fund. Enforced here in the
-- database rather than asserted in application code.
--
-- Funds are organised asset-manager-wise, so entitlement must be scoped to an
-- entity, not merely to a role name.

BEGIN;

CREATE TABLE core_user_scopes (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES core_users(id) ON DELETE RESTRICT,
    scope_type  VARCHAR(20) NOT NULL
                            CHECK (scope_type IN ('amc', 'trustee', 'custodian')),
    entity_id   BIGINT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, scope_type, entity_id),
    CONSTRAINT chk_core_user_scopes_entity CHECK (
        (scope_type = 'custodian' AND entity_id IS NULL) OR
        (scope_type <> 'custodian' AND entity_id IS NOT NULL)
    )
);

CREATE INDEX idx_core_user_scopes_user ON core_user_scopes (user_id);

CREATE OR REPLACE FUNCTION fn_enforce_custodian_trustee_separation()
RETURNS TRIGGER AS $$
DECLARE
    conflicting_fund BIGINT;
BEGIN
    -- A user holding custodian scope may not also hold trustee scope, and
    -- vice versa. The custodian and the trustee of a fund must be separate.
    IF NEW.scope_type = 'custodian' THEN
        IF EXISTS (SELECT 1 FROM core_user_scopes
                   WHERE user_id = NEW.user_id AND scope_type = 'trustee') THEN
            RAISE EXCEPTION
                'BSEC (Mutual Fund) Rules 2025: user % already holds trustee scope and may not also act as custodian',
                NEW.user_id;
        END IF;

    ELSIF NEW.scope_type = 'trustee' THEN
        IF EXISTS (SELECT 1 FROM core_user_scopes
                   WHERE user_id = NEW.user_id AND scope_type = 'custodian') THEN
            RAISE EXCEPTION
                'BSEC (Mutual Fund) Rules 2025: user % already holds custodian scope and may not also act as trustee',
                NEW.user_id;
        END IF;

        -- A trustee may not also be the AMC of one of its own funds.
        SELECT f.id INTO conflicting_fund
        FROM fund_funds f
        JOIN fund_trustees t ON t.id = f.trustee_id
        JOIN fund_amcs a     ON a.id = f.amc_id
        WHERE f.trustee_id = NEW.entity_id
          AND LOWER(a.name) = LOWER(t.name)
        LIMIT 1;

        IF conflicting_fund IS NOT NULL THEN
            RAISE EXCEPTION
                'BSEC (Mutual Fund) Rules 2025: fund % has the same entity as AMC and trustee',
                conflicting_fund;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_core_user_scopes_separation
    BEFORE INSERT OR UPDATE ON core_user_scopes
    FOR EACH ROW EXECUTE FUNCTION fn_enforce_custodian_trustee_separation();

COMMIT;
