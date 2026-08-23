# Marcar la cuenta master

Después de aplicar la migración `0011_perfiles_master.sql`, hay que
marcar manualmente cuál cuenta es la master — no hay una forma
declarativa de saberlo de antemano, y por diseño nadie puede
auto-promoverse a master vía la API (la tabla `perfiles` no tiene policy
de `update` para `authenticated`).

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
