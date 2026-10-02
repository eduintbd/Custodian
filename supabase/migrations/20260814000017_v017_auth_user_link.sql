-- V017: Link core_users to Supabase Auth identities.
--
-- Supabase Auth owns credentials in auth.users (UUID primary key).
-- core_users keeps its BIGSERIAL id because nearly every other table has a
-- foreign key to it, so the two are linked rather than merged:
--
--   auth.users  = credential store (Supabase Auth)
--   core_users  = application domain user (roles, permissions, FK target)
--
-- auth_user_id is nullable: service accounts and historical records may have
-- no corresponding Auth identity.
--
-- password_hash is retained but no longer populated. It is made nullable
-- rather than dropped so this change is reversible.

ALTER TABLE core_users
  ADD COLUMN auth_user_id UUID UNIQUE REFERENCES auth.users (id);

ALTER TABLE core_users
  ALTER COLUMN password_hash DROP NOT NULL;

COMMENT ON COLUMN core_users.auth_user_id IS
  'Supabase Auth identity. NULL for service accounts and pre-Auth records.';

COMMENT ON COLUMN core_users.password_hash IS
  'Deprecated as of V017. Supabase Auth owns credentials. Retained for rollback.';
