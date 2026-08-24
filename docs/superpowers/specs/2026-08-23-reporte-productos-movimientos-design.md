# Reporte de productos: entradas y utilizados — Design

## Problem

The user needs a report showing, by date and product, how much stock came
**in** (new deliveries) and how much went **out** (used during washes), plus
an on-demand Excel export. Only the "used" side exists today
(`uso_productos`, aggregated in `/reportes`'s "Totales de productos
usados" section via `totalesProductosUsados`). There is no concept of
stock **entries** anywhere in the codebase — `productos.stock_actual` is a
plain mutable column, and the only way it currently increases is a human
manually editing the number in the generic catalog editor
(`app/catalogos/productos/page.tsx`, via `CatalogoManager`), with no record
of when or how much was added.

## Goal

1. A new way to record a stock entry (a delivery arriving), with a date,
   product, and quantity, that increases `productos.stock_actual` and
   leaves an auditable row behind (mirroring how `registrar_uso_producto`
   already works for usage, in reverse).
2. A combined report — one row per date/product/quantity/type
   (entrada/salida) — filterable by the same period selector `/reportes`
   already uses (`Hoy`/`Esta semana`/`Este mes`/`Este año`).
3. An "Exportar a Excel" button on that report, producing a real `.xlsx`
   file client-side, on demand.

## Constraints (from the current codebase — verified, not assumed)

- `xlsx` (SheetJS) is already a dependency (`package.json`) and already
  produces genuine `.xlsx` workbooks client-side via
  `XLSX.utils.json_to_sheet` → `XLSX.writeFile` — see
  `lib/export/exportHistorialFallas.ts` / `components/ExportButtons.tsx`.
  That pattern is reused here, not the components themselves — both are
  hard-typed to `FallaReporte`, so this report gets its own small sibling
  files rather than a forced generalization.
- Every RLS-enabled table in this codebase follows one fixed pattern
  (`supabase/migrations/0008`, `0009`, `0014`):
  ```sql
  alter table <table> enable row level security;
  create policy "authenticated_full_access" on <table>
    for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
  grant select, insert, update, delete on <table> to authenticated, service_role;
  ```
  The new `entradas_productos` table follows this exact pattern — it's read
  directly via `supabase.from("entradas_productos").select(...)` (like
  `uso_productos` already is in `lib/domain/registroProductos.ts`), not only
  through the RPC, so table-level grants are required, not just the RPC's
  own `security definer` grant.
- `uso_productos` has no `fecha` column, only `created_at` — reads/reports
  against it already use `created_at` as the effective date (see
  `listarUsosProductoDeChequeo` in
  `docs/superpowers/specs/2026-08-23-chequeo-dos-fases-design.md`'s
  companion plan). The new `entradas_productos` table mirrors this with its
  own `fecha timestamptz not null default now()` — no join to `chequeos` is
  needed for either side of this report.
- Migration numbering: at design time the next free number is `0019`
  (`0018` is reserved by the separate, already-approved "chequeo en dos
  fases" plan). **Re-check `supabase/migrations/` for the actual next
  number when this spec moves to implementation** — the two plans are
  scheduled independently and either could land first.

## Non-goals

- No supplier/proveedor tracking, no purchase-order concept — just
  quantity, date, product, and an optional free-text note.
- No editing or deleting a past entry/usage row from the UI — matches the
  existing `uso_productos` behavior (also append-only, no edit/delete UI).
- No PDF export for this report (unlike the fallas report) — the user only
  asked for Excel.

## Database changes (migration `0019_entradas_productos.sql` — number to be
re-verified at implementation time)

```sql
create table entradas_productos (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references productos(id),
  cantidad numeric not null check (cantidad > 0),
  registrado_por uuid not null references auth.users(id),
  notas text,
  fecha timestamptz not null default now()
);

alter table entradas_productos enable row level security;

create policy "authenticated_full_access" on entradas_productos
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

grant select, insert, update, delete on entradas_productos to authenticated, service_role;

create or replace function registrar_entrada_producto(
  p_producto_id uuid,
  p_cantidad numeric,
  p_registrado_por uuid,
  p_notas text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a cero';
  end if;

  insert into entradas_productos (producto_id, cantidad, registrado_por, notas)
  values (p_producto_id, p_cantidad, p_registrado_por, p_notas);

  update productos
  set stock_actual = stock_actual + p_cantidad
  where id = p_producto_id;
end;
$$;

grant execute on function registrar_entrada_producto(uuid, numeric, uuid, text) to authenticated, service_role;
```

`anon` is never granted anything here (mirrors `0016`/`0017`'s revoke of
`anon` on every other RPC that writes data).

## Domain layer

### `lib/domain/productos.ts`

Add, alongside the existing `registrarUsoProducto`:

```typescript
export async function registrarEntradaProducto(
  supabase: SupabaseClient,
  productoId: string,
  cantidad: number,
  notas: string | undefined,
  registradoPor: string
): Promise<void> {
  if (cantidad <= 0) {
    throw new Error("La cantidad debe ser mayor a cero");
  }

  const { error } = await supabase.rpc("registrar_entrada_producto", {
    p_producto_id: productoId,
    p_cantidad: cantidad,
    p_registrado_por: registradoPor,
    p_notas: notas ?? null,
  });

  if (error) throw new Error(error.message);
}
```

### `lib/domain/reportes.ts`

Add:

```typescript
export interface MovimientoProducto {
  fecha: string;
  productoNombre: string;
  unidadMedida: string;
  tipo: "entrada" | "salida";
  cantidad: number;
}

interface FilaMovimiento {
  fecha: string;
  cantidad: number;
  productos: { nombre: string; unidad_medida: string } | null;
}

export async function movimientosProducto(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<MovimientoProducto[]> {
  const { data: entradas, error: entradasError } = await supabase
    .from("entradas_productos")
    .select("fecha, cantidad, productos(nombre, unidad_medida)")
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (entradasError) throw new Error(entradasError.message);

  const { data: usos, error: usosError } = await supabase
    .from("uso_productos")
    .select("created_at, cantidad, productos(nombre, unidad_medida)")
    .gte("created_at", desde)
    .lte("created_at", hasta);
  if (usosError) throw new Error(usosError.message);

  const filasEntrada = ((entradas ?? []) as unknown as FilaMovimiento[]).map((f) => ({
    fecha: f.fecha,
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    tipo: "entrada" as const,
    cantidad: f.cantidad,
  }));

  const filasUso = (
    (usos ?? []) as unknown as { created_at: string; cantidad: number; productos: { nombre: string; unidad_medida: string } | null }[]
  ).map((f) => ({
    fecha: f.created_at,
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    tipo: "salida" as const,
    cantidad: f.cantidad,
  }));

  return [...filasEntrada, ...filasUso].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );
}
```

## Export

### `lib/export/exportMovimientosProducto.ts` (new, sibling to
`exportHistorialFallas.ts` — same pattern, not a shared abstraction)

```typescript
import * as XLSX from "xlsx";
import type { MovimientoProducto } from "@/lib/domain/reportes";

function toRow(m: MovimientoProducto) {
  return {
    Fecha: new Date(m.fecha).toLocaleDateString("es-VE"),
    Producto: m.productoNombre,
    Tipo: m.tipo === "entrada" ? "Entrada" : "Salida",
    Cantidad: m.cantidad,
    Unidad: m.unidadMedida,
  };
}

export function buildMovimientosExcelWorkbook(movimientos: MovimientoProducto[]): XLSX.WorkBook {
  const sheet = XLSX.utils.json_to_sheet(movimientos.map(toRow));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Movimientos");
  return workbook;
}
```

### `components/ExportMovimientosButton.tsx` (new)

```typescript
"use client";

import * as XLSX from "xlsx";
import { buildMovimientosExcelWorkbook } from "@/lib/export/exportMovimientosProducto";
import type { MovimientoProducto } from "@/lib/domain/reportes";

export function ExportMovimientosButton({ movimientos }: { movimientos: MovimientoProducto[] }) {
  function exportarExcel() {
    const workbook = buildMovimientosExcelWorkbook(movimientos);
    XLSX.writeFile(workbook, "movimientos-productos.xlsx");
  }

  return (
    <button onClick={exportarExcel} className="rounded bg-green-600 px-3 py-1 text-white">
      Exportar Excel
    </button>
  );
}
```

## Pages

### `app/productos/entradas/page.tsx` (new, client component)

A single-product-at-a-time form — a delivery usually contains several
products, so the form clears and stays on the page after each submit
rather than navigating away (same one-at-a-time, stay-on-page shape as
`components/ProductoUsoForm.tsx`'s "Agregar producto" step, but each entry
is its own RPC call rather than a batched list):

- Product picker: reuse the same `<select>`-over-`listarActivos<Producto>`
  pattern `ProductoUsoForm`/`app/productos/registrar/[chequeoId]/page.tsx`
  already use.
- Cantidad (number input, same pattern as `ProductoUsoForm`).
- Notas (optional textarea).
- On submit: `registrarEntradaProducto(supabase, productoId, cantidad,
  notas || undefined, user.id)` (via `useCurrentUser`), then show a success
  message ("Entrada registrada: {cantidad} {unidadMedida} de {nombre}") and
  clear only `cantidad`/`notas` (keep the product selected, since a
  delivery often restocks the same product more than once in a row is
  unlikely — but clearing everything except leaving the picker's list
  loaded is fine either way; decide during implementation, not
  spec-critical).
- `<BackLink />` at the top, same error-handling pattern as every other
  form in this codebase.

### `app/reportes/page.tsx` (modified)

Add a new section, using the same `desdePeriodoISO`/`hastaPeriodoISO`
already computed there for "Totales de productos usados" (`app/reportes/page.tsx`'s
existing `calcularRangoPeriodo(periodo ?? "mes")` call) — call
`movimientosProducto(supabase, desdePeriodoISO, hastaPeriodoISO)` alongside
the other `Promise.all(...)` calls already in that page, and render:

```tsx
<section>
  <h2 className="mb-2 text-lg font-medium">Movimientos de productos</h2>
  <ExportMovimientosButton movimientos={movimientos} />
  {movimientos.length === 0 ? (
    <p className="text-sm text-gray-600">Sin movimientos en este periodo.</p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th className="pr-4">Fecha</th>
            <th className="pr-4">Producto</th>
            <th className="pr-4">Tipo</th>
            <th className="pr-4">Cantidad</th>
            <th>Unidad</th>
          </tr>
        </thead>
        <tbody>
          {movimientos.map((m, i) => (
            <tr key={i} className="border-t">
              <td className="pr-4 py-1">
                {new Date(m.fecha).toLocaleString("es-VE", { timeZone: "America/Caracas" })}
              </td>
              <td className="pr-4 py-1">{m.productoNombre}</td>
              <td className="pr-4 py-1">{m.tipo === "entrada" ? "Entrada" : "Salida"}</td>
              <td className="pr-4 py-1">{m.cantidad}</td>
              <td className="py-1">{m.unidadMedida}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}
</section>
```

Placement: right after the existing "Totales de productos usados" section
(they cover overlapping ground — totals vs. a raw movement log — so keep
them adjacent).

### `app/page.tsx` (home)

Add `{ href: "/productos/entradas", titulo: "Registrar entrada de producto" }`
to the `OPERACION` array, next to `"Registrar productos"`.

## Error handling

- `registrar_entrada_producto` rejects `cantidad <= 0` both client-side
  (mirrors `registrarUsoProducto`'s existing guard) and server-side (same
  `check (cantidad > 0)` constraint pattern `uso_productos` already uses).
- Every form/page here follows this codebase's existing
  `error.message` → `setError(...)` → `{error && <p className="text-red-600">{error}</p>}`
  pattern, and wraps its submit handler in `useSubmitOnce`.

## Testing

- Unit test for `buildMovimientosExcelWorkbook` (mirrors any existing test
  for `buildExcelWorkbook`, if one exists — check
  `tests/unit/export-historial-fallas.test.ts` or similar before writing;
  if none exists, this is the first one and should just assert the sheet
  has the right row count and column headers).
- Integration test for `registrarEntradaProducto` / `registrar_entrada_producto`:
  creates a product at a known `stock_actual`, registers an entrada,
  asserts `stock_actual` increased by exactly the entered quantity and an
  `entradas_productos` row exists with the right `producto_id`/`cantidad`.
  Also assert it rejects `cantidad <= 0`.
- Integration test for `movimientosProducto`: seed one `entradas_productos`
  row and one `uso_productos` row for the same product inside the query
  window, assert both come back with the correct `tipo`, and assert a row
  outside the window is excluded.
- Run the full existing suite to confirm `/reportes`'s existing sections
  (rankings, fallas, totals) are unaffected — this change only adds a new
  `Promise.all` entry and a new section, it doesn't touch any existing
  query.

## Open question for implementation time

Whether `app/productos/entradas/page.tsx`'s "keep the product selected vs.
reset everything" behavior after a successful submit — noted as "not
spec-critical" above — needs a decision; default to resetting the whole
form (simplest, matches how every other creation form in this codebase
behaves) unless told otherwise when this is implemented.
