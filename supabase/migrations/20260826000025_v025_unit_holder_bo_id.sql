-- V025: CDBL BO account number on the unit holder
-- Dependencies: V019 (registry_type), V024 (fund-only clients)
--
-- A dematerialised unit holder is identified at CDBL by their own Beneficial
-- Owner account number. That could not be modelled through
-- cst_custody_accounts, because V024 restricted cst_clients to mutual funds and
-- a custody account requires a client. The BO id is an attribute of the
-- investor, so it belongs on the unit holder.

BEGIN;

ALTER TABLE fund_unit_holders
    ADD COLUMN cdbl_bo_id VARCHAR(50);

-- A BO id is meaningless for a certificate holder, and required for a demat one.
ALTER TABLE fund_unit_holders
    ADD CONSTRAINT chk_fund_unit_holders_bo CHECK (
        (registry_type = 'demat_bo' AND cdbl_bo_id IS NOT NULL) OR
        (registry_type = 'e_certificate' AND cdbl_bo_id IS NULL)
    ) NOT VALID;

-- Existing demat rows predate the column; give them a deterministic BO id
-- derived from the holder id, in CDBL's 16-digit format.
UPDATE fund_unit_holders
   SET cdbl_bo_id = '1204' || LPAD(id::text, 12, '0')
 WHERE registry_type = 'demat_bo' AND cdbl_bo_id IS NULL;

UPDATE fund_unit_holders
   SET cdbl_bo_id = NULL
 WHERE registry_type = 'e_certificate';

ALTER TABLE fund_unit_holders VALIDATE CONSTRAINT chk_fund_unit_holders_bo;

COMMIT;
