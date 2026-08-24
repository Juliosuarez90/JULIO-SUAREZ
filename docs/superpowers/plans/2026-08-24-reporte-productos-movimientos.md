# Reporte de productos: entradas y utilizados Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let staff record stock deliveries ("entradas de producto") with an audit trail, and show a combined entrada/salida movement report on `/reportes` with an on-demand Excel export.

**Architecture:** A new `entradas_productos` table + `registrar_entrada_producto` RPC (mirrors the existing `uso_productos`/`registrar_uso_producto` pair, in reverse — increments stock instead of decrementing it). A new domain function `movimientosProducto` merges entradas and usos into one chronological list. A new page records entradas; `/reportes` gains a new section with an Excel export button reusing the existing `xlsx` client-side export pattern.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (Postgres/Auth), Zod, Vitest + Testing Library, `xlsx` (SheetJS).

**Spec:** `docs/superpowers/specs/2026-08-23-reporte-productos-movimientos-design.md`

## Global Constraints

- Migration file: `supabase/migrations/0019_entradas_productos.sql` (confirmed next free number — `0018_chequeo_dos_fases.sql` is the latest applied).
- `entradas_productos` gets the exact same RLS pattern every other table in this codebase uses (see `0008`, `0009`, `0014`): `enable row level security` + `authenticated_full_access` policy + `grant select, insert, update, delete ... to authenticated, service_role`.
- `registrar_entrada_producto` uses `security definer` + `set search_path = public, pg_temp`, granted to `authenticated, service_role`, and — per the hard lesson from `0016`/`0017`/`0018` — must explicitly `revoke execute ... from public` AND `revoke execute ... from anon` (a plain `grant ... to authenticated` is NOT sufficient on Supabase Cloud to keep `anon` out; see `0018_chequeo_dos_fases.sql`'s own comment for the full explanation).
- Every form in this codebase wraps its submit handler in `useSubmitOnce` and shows errors via `error.message` → `setError(...)` → `{error && <p className="text-red-600">{error}</p>}`.
- Every interior page starts with `<BackLink />` (`import { BackLink } from "@/components/BackLink";`).
- Run tests with `npx dotenv -e .env.test.local -- npm test` (local Supabase must be running — `npx supabase status`; `npx supabase start` if not, with Docker on PATH: `export PATH="/c/Users/Usuario/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH"`). Apply the new migration locally before running tests: `npx supabase db reset`.

---

### Task 1: Database migration — `entradas_productos` table and `registrar_entrada_producto` RPC

**Files:**
- Create: `supabase/migrations/0019_entradas_productos.sql`
- Create: `tests/integration/entradas-productos.test.ts`

**Interfaces:**
- Produces: table `entradas_productos(id, producto_id, cantidad, registrado_por, notas, fecha)`; SQL function `registrar_entrada_producto(uuid, numeric, uuid, text default null) returns void`, granted to `authenticated, service_role`, revoked from `public` and `anon`.

- [ ] **Step 1: Write the migration file**

```sql
-- supabase/migrations/0019_entradas_productos.sql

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

revoke execute on function registrar_entrada_producto(uuid, numeric, uuid, text) from public;
revoke execute on function registrar_entrada_producto(uuid, numeric, uuid, text) from anon;
```

- [ ] **Step 2: Apply the migration locally**

Run: `npx supabase db reset`
Expected: command exits 0, ends with "Finished supabase db reset".

- [ ] **Step 3: Write the integration test**

```typescript
// tests/integration/entradas-productos.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarEntradaProducto } from "@/lib/domain/productos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let productoId: string;
let usuarioId: string;
const createdEntradaProductoIds: string[] = [];

beforeAll(async () => {
  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto EP ${Date.now()}`, unidad_medida: "ml", stock_actual: 10, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `entrada-producto-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;
});

afterAll(async () => {
  for (const id of createdEntradaProductoIds) {
    await supabase.from("entradas_productos").delete().eq("id", id);
  }
  if (productoId) await supabase.from("productos").delete().eq("id", productoId);
  if (usuarioId) await supabase.auth.admin.deleteUser(usuarioId);
});

describe("registrarEntradaProducto", () => {
  it("increments stock_actual and leaves an entradas_productos row", async () => {
    await registrarEntradaProducto(supabase, productoId, 15, "Entrega de proveedor", usuarioId);

    const { data: producto } = await supabase
      .from("productos")
      .select("stock_actual")
      .eq("id", productoId)
      .single();
    expect(producto?.stock_actual).toBe(25);

    const { data: entradas } = await supabase
      .from("entradas_productos")
      .select("id, producto_id, cantidad, notas")
      .eq("producto_id", productoId);
    expect(entradas).toHaveLength(1);
    expect(entradas![0].cantidad).toBe(15);
    expect(entradas![0].notas).toBe("Entrega de proveedor");
    createdEntradaProductoIds.push(entradas![0].id);
  });

  it("rejects a cantidad of zero or less before calling the database", async () => {
    await expect(
      registrarEntradaProducto(supabase, productoId, 0, undefined, usuarioId)
    ).rejects.toThrow(/mayor a cero/i);
  });
});
```

- [ ] **Step 4: Run the test (it will fail — `registrarEntradaProducto` doesn't exist yet; that's Task 2)**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/entradas-productos.test.ts`
Expected: FAIL with a module-not-found or import error for `registrarEntradaProducto`. This is expected — Task 2 implements it.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0019_entradas_productos.sql tests/integration/entradas-productos.test.ts
git commit -m "feat: add entradas_productos table and registrar_entrada_producto RPC"
```

---

### Task 2: Domain layer — `registrarEntradaProducto` and `movimientosProducto`

**Files:**
- Modify: `lib/domain/productos.ts`
- Modify: `lib/domain/reportes.ts`
- Create: `tests/integration/movimientos-producto.test.ts`

**Interfaces:**
- Consumes: RPC `registrar_entrada_producto` from Task 1.
- Produces: `registrarEntradaProducto(supabase, productoId: string, cantidad: number, notas: string | undefined, registradoPor: string): Promise<void>`; `MovimientoProducto` type and `movimientosProducto(supabase, desde: string, hasta: string): Promise<MovimientoProducto[]>`.

- [ ] **Step 1: Add to `lib/domain/productos.ts`**

Append after the existing `registrarUsoProducto`:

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

- [ ] **Step 2: Run Task 1's test to see it now pass**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/entradas-productos.test.ts`
Expected: both tests pass.

- [ ] **Step 3: Add to `lib/domain/reportes.ts`**

Append at the end of the file:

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
    (usos ?? []) as unknown as {
      created_at: string;
      cantidad: number;
      productos: { nombre: string; unidad_medida: string } | null;
    }[]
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

- [ ] **Step 4: Write the integration test**

```typescript
// tests/integration/movimientos-producto.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarEntradaProducto } from "@/lib/domain/productos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import { movimientosProducto } from "@/lib/domain/reportes";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let productoId: string;
let vehiculoId: string;
let usuarioId: string;
let encargadoId: string;
let chequeoId: string;

beforeAll(async () => {
  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto MP ${Date.now()}`, unidad_medida: "ml", stock_actual: 100, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `MP${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `movimientos-producto-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado MP ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: chequeo } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, encargado_id: encargadoId })
    .select()
    .single();
  chequeoId = chequeo!.id;
});

afterAll(async () => {
  await supabase.from("entradas_productos").delete().eq("producto_id", productoId);
  await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoId);
  await supabase.from("chequeos").delete().eq("id", chequeoId);
  await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  await supabase.from("encargados").delete().eq("id", encargadoId);
  await supabase.from("productos").delete().eq("id", productoId);
  await supabase.auth.admin.deleteUser(usuarioId);
});

describe("movimientosProducto", () => {
  it("returns both an entrada and a salida for the product inside the window, and excludes rows outside it", async () => {
    await registrarEntradaProducto(supabase, productoId, 20, undefined, usuarioId);
    await registrarUsoProducto(supabase, chequeoId, productoId, 5);

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const movimientos = await movimientosProducto(supabase, desde, hasta);
    const propios = movimientos.filter((m) => m.productoNombre.startsWith("Producto MP"));

    expect(propios).toHaveLength(2);
    expect(propios.some((m) => m.tipo === "entrada" && m.cantidad === 20)).toBe(true);
    expect(propios.some((m) => m.tipo === "salida" && m.cantidad === 5)).toBe(true);

    const fueraDesde = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const fueraHasta = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const fuera = await movimientosProducto(supabase, fueraDesde, fueraHasta);
    expect(fuera.some((m) => m.productoNombre.startsWith("Producto MP"))).toBe(false);
  });
});
```

- [ ] **Step 5: Run the tests**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/entradas-productos.test.ts tests/integration/movimientos-producto.test.ts`
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add lib/domain/productos.ts lib/domain/reportes.ts tests/integration/movimientos-producto.test.ts
git commit -m "feat: add registrarEntradaProducto and movimientosProducto"
```

---

### Task 3: Excel export for movimientos

**Files:**
- Create: `lib/export/exportMovimientosProducto.ts`
- Create: `components/ExportMovimientosButton.tsx`
- Create: `tests/unit/export-movimientos-producto.test.ts`

**Interfaces:**
- Consumes: `MovimientoProducto` type from Task 2.
- Produces: `buildMovimientosExcelWorkbook(movimientos: MovimientoProducto[]): XLSX.WorkBook`; `<ExportMovimientosButton movimientos={MovimientoProducto[]} />`.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/unit/export-movimientos-producto.test.ts
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { buildMovimientosExcelWorkbook } from "@/lib/export/exportMovimientosProducto";

describe("buildMovimientosExcelWorkbook", () => {
  it("produces a workbook with one row per movimiento plus the header", () => {
    const workbook = buildMovimientosExcelWorkbook([
      {
        fecha: "2026-08-01T10:00:00Z",
        productoNombre: "Jabón",
        unidadMedida: "ml",
        tipo: "entrada",
        cantidad: 20,
      },
      {
        fecha: "2026-08-02T10:00:00Z",
        productoNombre: "Jabón",
        unidadMedida: "ml",
        tipo: "salida",
        cantidad: 5,
      },
    ]);

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Producto: "Jabón", Tipo: "Entrada", Cantidad: 20, Unidad: "ml" });
    expect(rows[1]).toMatchObject({ Producto: "Jabón", Tipo: "Salida", Cantidad: 5, Unidad: "ml" });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/unit/export-movimientos-producto.test.ts`
Expected: FAIL — `lib/export/exportMovimientosProducto` doesn't exist yet.

- [ ] **Step 3: Write `lib/export/exportMovimientosProducto.ts`**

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

- [ ] **Step 4: Run the test to see it pass**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/unit/export-movimientos-producto.test.ts`
Expected: PASS.

- [ ] **Step 5: Write `components/ExportMovimientosButton.tsx`**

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

- [ ] **Step 6: Commit**

```bash
git add lib/export/exportMovimientosProducto.ts components/ExportMovimientosButton.tsx tests/unit/export-movimientos-producto.test.ts
git commit -m "feat: add Excel export for product movements"
```

---

### Task 4: `app/productos/entradas/page.tsx` — record a stock entry

**Files:**
- Create: `app/productos/entradas/page.tsx`

**Interfaces:**
- Consumes: `registrarEntradaProducto` (Task 2), `listarActivos` (from `@/lib/domain/catalogos`, pre-existing), `useCurrentUser`, `useSubmitOnce`, `BackLink` (all pre-existing).

- [ ] **Step 1: Create the file**

```typescript
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarEntradaProducto } from "@/lib/domain/productos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { BackLink } from "@/components/BackLink";
import type { Producto } from "@/lib/domain/types";

export default function RegistrarEntradaProductoPage() {
  const { user } = useCurrentUser();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [productoId, setProductoId] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [notas, setNotas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setExito(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const producto = productos.find((p) => p.id === productoId);
      await registrarEntradaProducto(
        supabase,
        productoId,
        Number(cantidad),
        notas.trim() || undefined,
        user.id
      );
      setExito(
        `Entrada registrada: ${cantidad} ${producto?.unidadMedida ?? ""} de ${producto?.nombre ?? ""}`
      );
      setProductoId("");
      setCantidad("");
      setNotas("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Registrar entrada de producto</h1>
      <form onSubmit={submitOnce} className="space-y-4">
        <div>
          <label htmlFor="producto">Producto</label>
          <select
            id="producto"
            required
            value={productoId}
            onChange={(e) => setProductoId(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un producto</option>
            {productos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre} ({p.unidadMedida})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="cantidad">Cantidad</label>
          <input
            id="cantidad"
            type="number"
            required
            min="0.01"
            step="0.01"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="notas">Notas (opcional)</label>
          <textarea
            id="notas"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            className="mt-1 w-full rounded border p-1"
          />
        </div>
        {error && <p className="text-red-600">{error}</p>}
        {exito && <p className="text-green-700">{exito}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-brand p-2 font-medium text-black hover:bg-brand-dark disabled:opacity-50"
        >
          Registrar entrada
        </button>
      </form>
    </main>
  );
}
```

- [ ] **Step 2: Type check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds; `/productos/entradas` appears in the route table.

- [ ] **Step 3: Manual check**

With the dev server running: log in, go to `/productos/entradas`, submit an entry, confirm the success message shows the right product/quantity/unit and the form resets (product picker back to "Seleccione un producto", cantidad and notas cleared).

- [ ] **Step 4: Run the full test suite to confirm nothing else broke**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/productos/entradas/
git commit -m "feat: add page to register a product stock entry"
```

---

### Task 5: Wire into `/reportes` and the home page

**Files:**
- Modify: `app/reportes/page.tsx`
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `movimientosProducto` (Task 2), `ExportMovimientosButton` (Task 3).

- [ ] **Step 1: Update `app/reportes/page.tsx` — imports**

Add to the existing import block from `@/lib/domain/reportes`:

```typescript
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
  totalesProductosUsados,
  rankingExcelenciaPorLavador,
  historialChequeos,
  movimientosProducto,
} from "@/lib/domain/reportes";
```

Add a new import line:

```typescript
import { ExportMovimientosButton } from "@/components/ExportMovimientosButton";
```

- [ ] **Step 2: Add `movimientos` to the `let` declarations**

Add alongside the existing declarations (after `historialVehiculos`):

```typescript
  let movimientos: Awaited<ReturnType<typeof movimientosProducto>>;
```

- [ ] **Step 3: Add the call to the `Promise.all`**

Change:

```typescript
    [historial, ranking, porPunto, stockBajo, totalesProductos, rankingExcelencia, historialVehiculos] =
      await Promise.all([
        historialFallas(supabase, { desde: desdeISO, hasta: hastaISO }),
        rankingFallasPorLavador(supabase, desdeISO, hastaISO),
        fallasPorPuntoChecklist(supabase),
        productosBajoStockMinimo(supabase),
        totalesProductosUsados(supabase, desdePeriodoISO, hastaPeriodoISO),
        rankingExcelenciaPorLavador(supabase, desdeISO, hastaISO),
        historialChequeos(supabase, desdePeriodoISO, hastaPeriodoISO),
      ]);
```

To:

```typescript
    [historial, ranking, porPunto, stockBajo, totalesProductos, rankingExcelencia, historialVehiculos, movimientos] =
      await Promise.all([
        historialFallas(supabase, { desde: desdeISO, hasta: hastaISO }),
        rankingFallasPorLavador(supabase, desdeISO, hastaISO),
        fallasPorPuntoChecklist(supabase),
        productosBajoStockMinimo(supabase),
        totalesProductosUsados(supabase, desdePeriodoISO, hastaPeriodoISO),
        rankingExcelenciaPorLavador(supabase, desdeISO, hastaISO),
        historialChequeos(supabase, desdePeriodoISO, hastaPeriodoISO),
        movimientosProducto(supabase, desdePeriodoISO, hastaPeriodoISO),
      ]);
```

- [ ] **Step 4: Add the new section**

Insert right after the existing "Totales de productos usados" `</section>` closing tag (before the `{stockBajo.length > 0 && (...)}` block):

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

- [ ] **Step 5: Update `app/page.tsx`**

In the `OPERACION` array, add right after `"Registrar productos"`:

```typescript
const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/chequeos/pendientes", titulo: "Chequeos pendientes" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
  { href: "/productos/entradas", titulo: "Registrar entrada de producto" },
  { href: "/reportes", titulo: "Reportes" },
  { href: "/mantenimientos", titulo: "Historial de mantenimientos" },
  { href: "/mantenimientos/new", titulo: "Registrar mantenimiento" },
];
```

- [ ] **Step 6: Type check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 7: Manual check**

With the dev server running: register a product entrada and a product uso (via the existing `/productos/registrar` flow) within the same period, go to `/reportes`, confirm the "Movimientos de productos" section shows both rows with the correct Tipo, and confirm clicking "Exportar Excel" downloads a file.

- [ ] **Step 8: Run the full test suite one final time**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass.

- [ ] **Step 9: Commit**

```bash
git add app/reportes/page.tsx app/page.tsx
git commit -m "feat: show product movements report with Excel export on /reportes"
```
