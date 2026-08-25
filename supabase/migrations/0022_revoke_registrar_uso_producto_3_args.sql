-- supabase/migrations/0022_revoke_registrar_uso_producto_3_args.sql

-- Closes the 3-arg registrar_uso_producto that 0020 deliberately left open,
-- the same way iniciar_chequeo/completar_checklist_chequeo superseded
-- crear_chequeo. Split into its own migration purely for deployment order:
-- 0020 and 0021 are safe to apply while the previous release is still
-- serving traffic, and this one closes the door once the release that only
-- calls the 4-arg version is live.
--
-- APPLY THIS ONE AFTER DEPLOYING, not before. Applying it early breaks
-- "Registrar productos" for whoever is using the previous release.
revoke execute on function registrar_uso_producto(uuid, uuid, numeric) from authenticated;
