# Chequeo en dos fases — Design

## Problem

Today `crear_chequeo` creates a chequeo (vehículo + tipo de servicio +
encargado + lavadores) and its full 14-point checklist atomically, in one
RPC call, from a single form (`app/chequeos/new/page.tsx`). Nothing about
the chequeo exists in the database until the encargado finishes evaluating
every checklist point.

In practice: the encargado selects vehículo/lavadores/encargado, the wash
starts, and the cashier needs to register product usage against that
chequeo *while the wash is still in progress* — but she can't, because the
chequeo row doesn't exist yet. She has to wait until the encargado finishes
the entire checklist after the car is done.

Separately, product usage already supports being added incrementally
(`registrar_uso_producto` has no uniqueness constraint — see Constraints
below) — this already works today and needs no schema change. The one gap
is that the product-registration page doesn't show what was already
registered when a cashier returns to add more.

## Goal

Split chequeo creation into two independent steps:

1. **Iniciar chequeo** — vehículo + tipo de servicio + encargado +
   lavadores + notas de pertenencias, saved immediately. No checklist yet.
2. **Completar checklist** — the 14-point checklist evaluation, submitted
   later against the already-existing chequeo, once the wash is done.

Between steps 1 and 2, the chequeo is visible to the product-registration
flow exactly as it is today (that flow already doesn't care whether the
checklist exists — see Constraints).

## Constraints (from the current codebase — verified, not assumed)

- `chequeos.encargado_id` is `NOT NULL` with no default
  (`supabase/migrations/0015_chequeo_encargado.sql`) — a chequeo cannot
  exist without an encargado, which fits step 1 fine since encargado is
  already picked before the checklist in the current UI.
- `chequeo_items` has **no unique constraint** and no DB-level requirement
  of exactly 14 rows — the "exactly 14" rule is enforced only client-side
  today, in `crearChequeoSchema` (`lib/domain/validation.ts`) via
  `.length(14, ...)`. The DB itself only requires "at least 1" (enforced
  inside `crear_chequeo`'s body). This means nothing in the DB blocks a
  "shell" chequeo (0 checklist items) from existing indefinitely.
- `uso_productos` has **no unique constraint** on `(chequeo_id,
  producto_id)`, and `registrar_uso_producto` does a plain `insert`, never
  an upsert. Calling it twice for the same chequeo+producto already
  produces two summed rows — confirmed via
  `lib/domain/reportes.ts`'s `totalesProductosUsados`, which sums grouped
  by `producto_id` in JS. **No change needed here.**
- `listarChequeosRecientes` (`lib/domain/registroProductos.ts`) time-windows
  on `chequeos.fecha_hora` only — it does not check for checklist
  completeness. A chequeo with zero checklist items already appears in the
  cashier's list today. **No change needed here either.**
- `historialChequeos` (`lib/domain/reportes.ts`, used by `/reportes`) joins
  `vehiculos`, `encargados`, `chequeo_lavadores(lavadores)`,
  `uso_productos(productos)` — it never references `chequeo_items`, so a
  chequeo with a pending checklist renders there safely (empty/partial
  data in unrelated columns only). **No change needed here.**
- The ranking/fallas report functions (`rankingFallasPorLavador`,
  `rankingExcelenciaPorLavador`, `fallasPorPuntoChecklist`) all derive from
  `chequeo_items`/`fallas` — they will simply undercount until the
  checklist is completed, which is correct, expected behavior (not a bug
  to fix).

## Non-goals

- No partial/point-by-point checklist saving. The checklist is still
  submitted as one complete unit of 14 items in step 2 — only the *timing*
  relative to chequeo creation changes.
- No cancel/delete flow for a chequeo stuck in "pendiente" state.
- No dedup/merge UI for repeated product lines — the existing
  multi-row-sum behavior is kept as-is; the only change is surfacing what
  already exists.

## Database changes (migration `0018_chequeo_dos_fases.sql`)

Next available migration number confirmed as `0018` (last is
`0017_revoke_anon_execute.sql`).

### New function: `iniciar_chequeo`

```sql
create or replace function iniciar_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_encargado_id uuid,
  p_notas_pertenencias text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_chequeo_id uuid;
  v_lavador uuid;
begin
  if array_length(p_lavadores, 1) is null then
    raise exception 'Debe indicar al menos un lavador';
  end if;

  if p_encargado_id is null then
    raise exception 'Debe indicar un encargado';
  end if;

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por, encargado_id, notas_pertenencias)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por, p_encargado_id, p_notas_pertenencias)
  returning id into v_chequeo_id;

  foreach v_lavador in array p_lavadores loop
    insert into chequeo_lavadores (chequeo_id, lavador_id)
    values (v_chequeo_id, v_lavador);
  end loop;

  return v_chequeo_id;
end;
$$;

grant execute on function iniciar_chequeo(uuid, text, uuid, uuid[], uuid, text) to authenticated, service_role;
```

### New function: `completar_checklist_chequeo`

```sql
create or replace function completar_checklist_chequeo(
  p_chequeo_id uuid,
  p_registrado_por uuid,
  p_items jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_item_id uuid;
  v_descripcion_falla text;
  v_vehiculo_id uuid;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe evaluar al menos un punto del checklist';
  end if;

  select vehiculo_id into v_vehiculo_id from chequeos where id = p_chequeo_id;
  if v_vehiculo_id is null then
    raise exception 'Chequeo no encontrado';
  end if;

  if exists (select 1 from chequeo_items where chequeo_id = p_chequeo_id) then
    raise exception 'Este chequeo ya tiene el checklist completado';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_descripcion_falla := v_item->>'descripcion_falla';

    if (v_item->>'resultado') = 'corregir' and coalesce(trim(v_descripcion_falla), '') = '' then
      raise exception 'Debe indicar una descripción de falla para cada punto marcado como Corregir';
    end if;

    insert into chequeo_items (chequeo_id, punto_checklist_id, resultado)
    values (
      p_chequeo_id,
      (v_item->>'punto_checklist_id')::uuid,
      (v_item->>'resultado')::resultado_checklist
    )
    returning id into v_item_id;

    if (v_item->>'resultado') = 'corregir' then
      insert into fallas (chequeo_item_id, vehiculo_id, descripcion, reportado_por, estado)
      values (v_item_id, v_vehiculo_id, v_descripcion_falla, p_registrado_por, 'abierta');
    end if;
  end loop;
end;
$$;

grant execute on function completar_checklist_chequeo(uuid, uuid, jsonb) to authenticated, service_role;
```

The double-completion guard (`exists (select 1 from chequeo_items ...)`)
exists because the DB has no unique constraint to fall back on and
`useSubmitOnce` only guards against a double-click in the same page
session, not against navigating back and resubmitting.

### Old function `crear_chequeo`

Left in place (migrations are immutable history — matches the existing
`0016`/`0017` pattern), but revoke `authenticated`'s EXECUTE grant in this
same migration, since nothing will call it after this change:

```sql
revoke execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text) from authenticated;
```

## Domain layer (`lib/domain/`)

### `lib/domain/types.ts`

Add:

```ts
export interface IniciarChequeoInput {
  vehiculoId: string;
  tipoServicio: string;
  registradoPor: string;
  lavadores: string[];
  encargadoId: string;
  notasPertenencias?: string;
}
```

`ChequeoItemInput` already exists and is reused for step 2 unchanged.

### `lib/domain/validation.ts`

- Add `iniciarChequeoSchema`: `vehiculoId` (uuid), `tipoServicio`
  (non-empty string), `registradoPor` (uuid), `lavadores` (array, min 1
  uuid), `encargadoId` (uuid), `notasPertenencias` (optional string).
- Add `completarChecklistSchema`: `items` (array, `.length(14, "Debe
  evaluar los 14 puntos del checklist")`), with the same
  corregir-requires-descripcion `.refine(...)` rule `crearChequeoSchema`
  has today (read the current schema before writing this — copy its
  refine logic verbatim rather than re-deriving it).
- Remove `crearChequeoSchema` — dead code once nothing calls
  `crearChequeo`.

### `lib/domain/chequeos.ts`

- Add `iniciarChequeo(supabase, input: IniciarChequeoInput):
  Promise<string>` — validates with `iniciarChequeoSchema`, calls
  `supabase.rpc("iniciar_chequeo", { p_vehiculo_id, p_tipo_servicio,
  p_registrado_por, p_lavadores, p_encargado_id, p_notas_pertenencias })`,
  returns the new id, throws `error.message` on failure (mirror
  `crearChequeo`'s existing error handling exactly).
- Add `completarChecklistChequeo(supabase, chequeoId: string,
  registradoPor: string, items: ChequeoItemInput[]): Promise<void>` —
  validates `{ items }` with `completarChecklistSchema`, calls
  `supabase.rpc("completar_checklist_chequeo", { p_chequeo_id: chequeoId,
  p_registrado_por: registradoPor, p_items: ... })` (same item-mapping
  shape `crearChequeo` uses today for `p_items`), throws `error.message` on
  failure.
- Remove `crearChequeo` — dead code once nothing calls it.

### `lib/domain/registroProductos.ts`

- Add `listarChequeosPendientes(supabase)`: fetch `chequeos` (embed
  `vehiculos(placa, marca_modelo)`, `encargados(nombre)`), ordered
  `fecha_hora desc`, capped at `.limit(100)` (no time window — a pending
  chequeo should stay visible until someone completes it, not disappear
  after N hours). Separately fetch `chequeo_items` selecting only
  `chequeo_id`, build a `Set` of chequeo ids that already have at least one
  item, and filter the chequeos list to exclude those ids (mirrors the
  existing TS-side set-filtering style already used in
  `listarChequeosRecientes`'s `tieneProductos` computation — do not invent
  a SQL view for this).
- Add `listarUsosProductoDeChequeo(supabase, chequeoId: string)`: fetch
  `uso_productos` for that `chequeo_id`, embedding `productos(nombre,
  unidad_medida)`, ordered `created_at`. Returns `{ productoNombre,
  unidadMedida, cantidad }[]`.

## Pages

### `app/chequeos/new/page.tsx` (rewritten)

- Keeps `VehiculoPicker`, `TipoServicioPicker`, `EncargadoPicker`,
  `LavadoresPicker`.
- Adds its own `notasPertenencias` textarea directly on this page (moved
  out of `ChecklistForm` — see below). Label: "Pertenencias encontradas".
- Removes `ChecklistForm` and the `puntos_checklist` fetch entirely — this
  page no longer touches the checklist at all.
- Submit button label: "Iniciar chequeo". Enabled once
  vehículo/tipoServicio/encargado/lavadores are all set (same gating
  pattern the page already uses). Calls `iniciarChequeo`; on success,
  `clearDraft()` then `router.push("/chequeos/pendientes")`.
- Keep the existing `useDraft("chequeo-nuevo", ...)` / `useSubmitOnce`
  patterns.
- Add `<BackLink />` at the top (consistent with every other interior
  page).

### `components/ChecklistForm.tsx` (modified)

- Remove the `notasPertenencias` state, textarea, and the second
  `onSubmit` parameter. New contract: `{ puntos: PuntoChecklist[],
  onSubmit: (items: ChequeoItemInput[]) => void, disabled?: boolean }`.
- Every other behavior (per-point radio buttons, required
  descripción-falla textarea when "Corregir" is picked) stays identical.

### `app/chequeos/pendientes/page.tsx` (new, server component)

- Calls `listarChequeosPendientes(supabase)`.
- Renders a list (same visual pattern as `app/productos/registrar/page.tsx`):
  placa — tipo de servicio — encargado — hora, each linking to
  `/chequeos/pendientes/[chequeoId]`.
- Empty state: "No hay chequeos pendientes de checklist."
- `<BackLink />` at the top, same error-boundary-via-try/catch pattern as
  `app/productos/registrar/page.tsx` for the data fetch.

### `app/chequeos/pendientes/[chequeoId]/page.tsx` (new, client component)

- Loads active `puntos_checklist` (same fetch `app/chequeos/new/page.tsx`
  used to do) and the chequeo summary (`tipo_servicio`,
  `vehiculos(placa)`) the same direct-query way
  `app/productos/registrar/[chequeoId]/page.tsx` already does.
- Renders `<ChecklistForm puntos={puntos} onSubmit={...} disabled={...} />`.
- On submit: calls `completarChecklistChequeo(supabase, chequeoId,
  user.id, items)` (needs the current user id — use
  `useCurrentUser()`, same hook `app/chequeos/new/page.tsx` and
  `app/mantenimientos/new/page.tsx` already use), then
  `router.push("/reportes")` (same terminal redirect the old flow used).
- `<BackLink />` at the top.

### `app/page.tsx` (home)

Add to the `OPERACION` array:

```ts
{ href: "/chequeos/pendientes", titulo: "Chequeos pendientes" },
```

Placed right after `"Nuevo chequeo de lavado"`, before `"Reportar falla"`.

### `app/productos/registrar/[chequeoId]/page.tsx` (modified)

- Also call `listarUsosProductoDeChequeo(supabase, chequeoId)` alongside
  the existing product/chequeo fetches.
- Render a "Productos ya registrados" section above `ProductoUsoForm`
  (list of `nombre — cantidad unidadMedida`, or "Ningún producto
  registrado todavía" if empty).
- No change to the submit behavior itself — still appends new rows via
  `registrarUsoProducto` in a loop, exactly as today.

## Error handling

- `iniciar_chequeo`: same validation as `crear_chequeo` had, minus the
  checklist requirement (lavadores non-empty, encargado required).
- `completar_checklist_chequeo`: same checklist validation as before
  (exactly 14 items enforced client-side, corregir needs descripción
  enforced both client-side and server-side), plus the new
  already-completed guard. All surfaced through the existing
  `error.message` → `setError(...)` pattern every form in this codebase
  already uses.
- Both new pages wrap their submit handler in `useSubmitOnce`, matching
  every existing form.

## Testing

- Unit tests for `iniciarChequeoSchema` and `completarChecklistSchema`
  (valid input passes; missing lavadores/encargado/items fails; corregir
  without descripción fails) — mirror the structure of the existing
  `crearChequeoSchema` tests, which are being removed.
- Unit tests for `iniciarChequeo` and `completarChecklistChequeo` (mock
  supabase client, assert the RPC name and exact param mapping) — mirror
  the existing `crearChequeo` test structure, which is being removed.
- Unit test for `listarChequeosPendientes`'s filtering logic (a chequeo
  with zero `chequeo_items` rows is included; one with at least one row is
  excluded).
- Unit test for `listarUsosProductoDeChequeo` (maps rows correctly,
  returns empty array when none exist).
- Run the full existing suite and confirm nothing else broke — in
  particular check for any existing test referencing `crearChequeo`,
  `crearChequeoSchema`, or `ChecklistForm`'s two-argument `onSubmit` (the
  signature is narrowing from 2 params to 1), and update/remove those
  tests as part of this change rather than leaving them red.

## Migration numbering

Next migration file: `supabase/migrations/0018_chequeo_dos_fases.sql`.
