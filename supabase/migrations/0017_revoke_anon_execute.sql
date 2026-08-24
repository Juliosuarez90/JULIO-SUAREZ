-- 0016's `revoke ... from public` had no measurable effect on Supabase
-- Cloud: an unauthenticated curl call to crear_chequeo (using the anon
-- key, no Authorization header) still reached the function body after
-- that migration applied. Checking information_schema.routine_privileges
-- directly showed why: `anon` holds its own EXPLICIT EXECUTE grant on
-- crear_chequeo/registrar_uso_producto/handle_new_user, separate from
-- PUBLIC. Supabase Cloud projects apply a schema-level default-privilege
-- rule that auto-grants EXECUTE on every new `public` function to
-- `anon`, `authenticated`, and `service_role`, regardless of what a
-- migration's own `grant execute ... to` statement says — so revoking
-- from PUBLIC removes an inheritance path that was never the actual
-- source of `anon`'s access.
--
-- The real fix is revoking `anon`'s explicit grant directly.
-- `authenticated` keeps EXECUTE on crear_chequeo/registrar_uso_producto
-- (that access is intentional — the whole app is authenticated users
-- calling these). handle_new_user is revoked from `authenticated` too,
-- since it's meant to run only via its own auth.users insert trigger
-- (as postgres), never called directly by any application role.
revoke execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text) from anon;
revoke execute on function registrar_uso_producto(uuid, uuid, numeric) from anon;
revoke execute on function handle_new_user() from anon, authenticated;
