# Catálogos Rápidos, Lavadores como Roster, y Usuarios Master

**Fecha:** 2026-08-23
**Estado:** Aprobado por el usuario, pendiente de plan de implementación
**Contexto:** Segunda tanda de feedback tras probar la app en uso real, tras
el rediseño de registro de productos (ver
`docs/superpowers/specs/2026-08-23-registro-productos-design.md`).

## 1. Propósito

Cinco cambios relacionados, agrupados porque se decidieron juntos y se
construyen en una sola pasada:

1. Agregar color al catálogo de vehículos.
2. Convertir "tipo de servicio" de texto libre a catálogo, con alta rápida
   desde el mismo flujo de chequeo.
3. Convertir "lavadores" de cuentas de acceso a una lista simple de nombres
   (sin login), usada para marcar quién lavó cada vehículo.
4. Introducir un único usuario "master" (el dueño del negocio) que es el
   único que puede crear cuentas de acceso nuevas para el resto del
   personal — la primera vez que esta app distingue entre usuarios, hasta
   ahora deliberadamente sin roles.
5. Agregar un reporte de "mejor lavador" (más marcas de Excelente),
   complemento del ranking de fallas que ya existe.

## 2. Alcance y principios que se mantienen

- Un solo local — sin cambios aquí.
- **Se mantiene "sin roles" para todo excepto la creación de usuarios** —
  el master no tiene ningún permiso adicional sobre vehículos, chequeos,
  fallas, productos, mantenimientos ni reportes. Su único privilegio
  especial es poder crear cuentas de acceso nuevas. Esta es una excepción
  puntual y acotada, no el inicio de un sistema de roles general.
- Los lavadores dejan de necesitar credenciales — no afecta quién puede
  usar la app (eso lo sigue definiendo tener o no una cuenta de acceso).
- Sin backfill de datos reales: la app no está en producción todavía, así
  que los cambios de esquema no necesitan preservar filas de prueba
  existentes.

## 3. Modelo de datos

### 3.1 Vehículos — color

```sql
alter table vehiculos add column color text not null default '';
```

`default ''` para no romper filas existentes de prueba; el formulario de
alta (`/catalogos/vehiculos`) pasa a pedir el campo como obligatorio para
altas nuevas (validado en la app, no en la base de datos, igual que
`placa`/`marca_modelo`/`tipo` hoy).

### 3.2 Tipos de servicio — catálogo nuevo

```sql
create table tipos_servicio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table tipos_servicio enable row level security;
create policy "authenticated_full_access" on tipos_servicio
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
grant select, insert, update, delete on tipos_servicio to authenticated, service_role;
```

`chequeos.tipo_servicio` **no cambia** — sigue siendo `text`. El catálogo
es la fuente del texto que se guarda, no una relación formal; esto evita
tocar `crear_chequeo` o migrar datos existentes. Se siembra vacío (el
usuario agrega sus tipos reales desde la app, con la alta rápida del
punto 5.2).

### 3.3 Lavadores — de cuentas de acceso a roster simple

```sql
create table lavadores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table lavadores enable row level security;
create policy "authenticated_full_access" on lavadores
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
grant select, insert, update, delete on lavadores to authenticated, service_role;

-- chequeo_lavadores pasa de apuntar a auth.users a apuntar a lavadores.
-- Sin datos reales que preservar; se recrea la tabla con la nueva FK.
drop table if exists chequeo_lavadores;
create table chequeo_lavadores (
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  lavador_id uuid not null references lavadores(id),
  primary key (chequeo_id, lavador_id)
);
alter table chequeo_lavadores enable row level security;
create policy "authenticated_full_access" on chequeo_lavadores
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
grant select, insert, update, delete on chequeo_lavadores to authenticated, service_role;
```

`chequeos.registrado_por` **no cambia** — sigue siendo el usuario de la
app (con cuenta de acceso) que registró el chequeo, un concepto distinto
de "quién lavó el carro".

`crear_chequeo` (RPC) se actualiza: el parámetro `p_lavadores uuid[]`
ahora son ids de `lavadores`, no de `auth.users`; el `insert into
chequeo_lavadores` pasa a usar `lavador_id` en vez de `usuario_id`. La
validación existente ("debe indicar al menos un lavador") no cambia.

**Limpieza relacionada:** `usuarios_publicos` (la vista sobre `auth.users`
creada para que `LavadoresPicker` mostrara emails) queda sin ningún uso
una vez que el ranking y el picker de lavadores dejan de depender de
cuentas de acceso. Se elimina junto con su grant. Esto cierra, como
efecto secundario, el hallazgo de seguridad pendiente de la revisión
final del app base (`auth_users_exposed`, ver ledger de esa fecha): la
tabla `perfiles` que se introduce en la sección 3.4 existe por una razón
distinta (marcar quién es el master), no fue creada para reemplazar esta
vista — pero al eliminar la vista directamente, ya no queda nada que
reemplazar, y el pendiente se cierra sin trabajo adicional.

### 3.4 Perfiles y usuario master

```sql
create table perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  es_master boolean not null default false,
  created_at timestamptz not null default now()
);

alter table perfiles enable row level security;
create policy "authenticated_read_perfiles" on perfiles
  for select using (auth.role() = 'authenticated');
grant select on perfiles to authenticated, service_role;
-- Sin policy de insert/update/delete para 'authenticated': solo el
-- trigger (como postgres) y ajustes manuales tocan esta tabla. Nadie
-- puede auto-promoverse a master vía la API.

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.perfiles (id, es_master) values (new.id, false);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

Después de aplicar la migración, se marca manualmente la cuenta
`admin@lavado.local` como master (`update perfiles set es_master = true
where id = '<su-id>'`) — un paso operativo, no parte de la migración en sí
(no hay forma declarativa de saber ese id de antemano).

## 4. Creación de usuarios — seguridad

La creación de una cuenta de acceso nueva requiere la `service_role key`
de Supabase, que **nunca** puede llegar al navegador. El flujo:

1. La pantalla `/usuarios/nuevo` (solo enlazada desde el menú principal si
   `es_master` es `true` para el usuario actual — chequeado server-side en
   `app/page.tsx`, que ya es un Server Component) pide correo y
   contraseña.
2. El formulario llama a una Next.js Route Handler
   (`app/api/usuarios/route.ts`, `POST`) — nunca a Supabase directamente
   desde el cliente para esta operación.
3. La Route Handler: (a) extrae el token del header `Authorization: Bearer
   <access_token>` que envía el cliente y lo valida con
   `auth.getUser(token)` usando un cliente construido con la anon key
   (no lectura de sesión vía cookie/`@supabase/ssr` — un test de
   integración con `fetch` crudo no puede fabricar el formato de cookie
   que usa `@supabase/ssr`, así que el token se manda explícito en el
   header); (b) vuelve a consultar `perfiles.es_master` para ese usuario
   usando ese mismo cliente scoped al token (respeta RLS); si no es
   `true`, responde `403` sin tocar nada más; (c) si es master, usa un
   cliente separado construido con `SUPABASE_SERVICE_ROLE_KEY` (variable
   de entorno solo de servidor, nunca `NEXT_PUBLIC_*`) — reservado solo
   para esta llamada — para invocar
   `auth.admin.createUser({ email, password, email_confirm: true })`.
4. El trigger de la sección 3.4 crea automáticamente el `perfiles` row
   (`es_master: false`) para la cuenta nueva — no hace falta hacerlo a
   mano en la Route Handler.

`SUPABASE_SERVICE_ROLE_KEY` se agrega a `.env.local` (ya gitignored, mismo
archivo donde ya viven `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY`) — el valor
real hay que pedírselo al usuario o sacarlo de `npx supabase status`, no
inventarlo.

## 5. Flujos de UI

### 5.1 Vehículos

`CatalogoManager` en `/catalogos/vehiculos` gana un campo más ("Color") en
su formulario de alta, igual que los que ya tiene. Sin cambios de
componente, solo de configuración de campos.

### 5.2 Tipo de servicio — selector con alta rápida

En `/chequeos/new`, el `<input>` de texto libre para "Tipo de servicio" se
reemplaza por un componente nuevo `TipoServicioPicker`: un `<select>` con
los tipos activos, más un botón "+" al lado. Al tocar "+", aparece un
campo de texto y un botón "Guardar" en línea (sin salir de la pantalla);
al guardar, se crea el tipo nuevo (`crearItem`), se recarga la lista y
queda seleccionado automáticamente. También se agrega la página de
catálogo estándar `/catalogos/tipos-servicio` (con `CatalogoManager`,
igual que vehículos/productos/equipos) para gestionarlos igual que
cualquier otro catálogo cuando no se está a mitad de un chequeo.

### 5.3 Lavadores — roster con alta rápida

Mismo patrón que 5.2: `LavadoresPicker` pasa a leer de `lavadores` (en vez
de `usuarios_publicos`), sigue mostrando checkboxes, y gana un botón "+"
para agregar un lavador nuevo sin salir del chequeo. Página de catálogo
estándar `/catalogos/lavadores` para gestión general. La cantidad de
lavadores seleccionables sigue sin límite máximo (como hoy — "1, 2 o 3" en
la práctica, pero no una regla dura de la app).

### 5.4 Crear usuario (solo master)

`/usuarios/nuevo`: formulario simple con correo y contraseña, botón
"Crear cuenta", protegido por `useSubmitOnce`. Al terminar, muestra un
mensaje de éxito ("Cuenta creada para {email}") y limpia el formulario
para poder crear otra sin recargar la página — no navega a ningún otro
lado (no hay una pantalla de "lista de usuarios" en esta versión). El
enlace a esta pantalla en el menú principal (`app/page.tsx`) solo aparece
si `es_master` es `true` para la sesión actual.

### 5.5 Reporte "mejor lavador"

En `/reportes`, una sección nueva "Mejor lavador (más Excelente)", con la
misma forma visual que la sección existente "Ranking de fallas por
lavador" pero mostrando el conteo de puntos marcados Excelente por
lavador, ordenado de mayor a menor, en la misma ventana de 90 días que ya
usa el resto de la página. Reutiliza el componente `RankingLavadores`
(que ya recibe una lista de `{usuarioId/lavadorId, nombre/email, total}` —
se generaliza mínimamente para aceptar cualquier lista con esa forma, sin
asumir que el nombre viene de un email).

## 6. Reportes — cambios a lo existente

`rankingFallasPorLavador` deja de necesitar la vista `usuarios_publicos`:
al ser `chequeo_lavadores.lavador_id` una referencia directa a
`lavadores(nombre)`, el nombre se obtiene con un `select` directo a esa
tabla en vez de una consulta aparte a `auth.users`. Mismo criterio de
conteo que hoy (una falla cuenta individualmente para cada lavador del
chequeo, no una vez por chequeo) — no cambia, solo cambia de dónde sale el
nombre a mostrar.

La nueva consulta de "mejor lavador" sigue el mismo patrón, pero cuenta
`chequeo_items` con `resultado = 'excelente'` en vez de filas de `fallas`
— no necesita pasar por la tabla `fallas` en absoluto, ya que un punto
excelente nunca genera una.

## 7. Manejo de errores y casos límite

- Un usuario no-master que intenta llamar directamente a
  `POST /api/usuarios` (sin pasar por la UI) recibe `403` — la
  verificación server-side es la que realmente protege esto, el ocultar
  el enlace en el menú es solo una comodidad de UI, no la seguridad real.
- Crear una cuenta con un correo que ya existe: Supabase Admin API
  devuelve un error, la Route Handler lo propaga como `400`/mensaje
  legible, el formulario lo muestra igual que cualquier otro error de
  esta app (estado `error` + mensaje en rojo).
- Un chequeo sin lavadores sigue rechazado por `crear_chequeo` (la
  validación existente no cambia, solo el tipo de dato que valida).

## 8. Fuera de alcance (esta versión)

- Cualquier permiso adicional para el master más allá de crear usuarios
  (por ejemplo, desactivar cuentas, resetear contraseñas de otros,
  eliminar usuarios) — no pedido, no se construye.
- Pantalla de listado/gestión de usuarios existentes.
- Migrar datos de `chequeo_lavadores` existentes al nuevo esquema — no
  hay datos reales que preservar.
- Límite máximo de lavadores por chequeo.
- Transferir quién es el master a otra cuenta desde la UI (por ahora,
  solo editable directo en la base de datos).
