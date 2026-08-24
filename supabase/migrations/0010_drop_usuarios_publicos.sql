-- No longer used: LavadoresPicker and the ranking report both moved to
-- the `lavadores` roster (see 0009_lavadores_roster.sql and the
-- lib/domain/reportes.ts rename that followed it). Dropping this view
-- also closes the `auth_users_exposed` advisory finding that was
-- deliberately parked (not fixed) in 0005_security_hardening.sql — see
-- that migration's long comment for the full history. There is nothing
-- left to replace it with; it's simply gone.
drop view if exists usuarios_publicos;
