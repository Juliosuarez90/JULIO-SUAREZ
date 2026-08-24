-- Supabase's cloud security advisor flagged (first surfaced against the
-- production project, never visible locally) that crear_chequeo,
-- registrar_uso_producto, and handle_new_user are all callable by the
-- unauthenticated `anon` role via PostgREST. Postgres grants EXECUTE to
-- PUBLIC by default on every new function unless explicitly revoked, and
-- none of the migrations that created these three functions ever did
-- that revoke — the earlier `grant execute ... to authenticated,
-- service_role` statements only ADDED grants, they never removed the
-- implicit PUBLIC one. `anon` inherits from PUBLIC, so an unauthenticated
-- caller who guessed/enumerated a valid vehiculo/producto/user uuid could
-- call these RPCs without ever signing in.
--
-- handle_new_user is additionally meant to run ONLY via its own trigger
-- (as postgres, on auth.users insert) — it was never meant to be
-- independently callable via the Data API at all, by anyone.
--
-- NOTE (superseded by 0017): this revoke-from-PUBLIC turned out to have
-- no effect on Supabase Cloud — see 0017_revoke_anon_execute.sql for why
-- and for the actual fix. Left as-applied history, not rewritten, since
-- it was already applied to the cloud project under this name.
revoke execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text) from public;
revoke execute on function registrar_uso_producto(uuid, uuid, numeric) from public;
revoke execute on function handle_new_user() from public;
