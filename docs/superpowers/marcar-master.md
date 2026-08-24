# Marcar la cuenta master

Después de aplicar la migración `0011_perfiles_master.sql`, hay que
marcar manualmente cuál cuenta es la master — no hay una forma
declarativa de saberlo de antemano, y por diseño nadie puede
auto-promoverse a master vía la API (la tabla `perfiles` no tiene grant
de `update` para `authenticated`).

La migración incluye un backfill (`insert into public.perfiles (id)
select id from auth.users on conflict (id) do nothing;`), así que toda
cuenta que ya existiera antes de aplicar `0011_perfiles_master.sql` —
incluida la cuenta admin que se va a marcar como master — ya tiene su
fila en `perfiles` al momento de correr el `update` de abajo.

Con la Service Role Key (nunca la anon key), ejecutar contra la base
real:

```sql
update perfiles
set es_master = true
where id = (select id from auth.users where email = 'admin@lavado.local');
```

Ajustar el email según corresponda al entorno (local, producción). Solo
debería haber una cuenta marcada como master a la vez — esta versión de
la app no construye un flujo para transferir o revocar el estado de
master desde la UI.
