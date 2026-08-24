# Registro de Productos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move product-usage registration out of the checker's checklist flow
into a standalone cashier-facing screen tied to recent chequeos, seed the
catalog with the business's real 10 products, and add a usage-totals report
section.

**Architecture:** No schema changes beyond a seed migration — `productos` and
`uso_productos` already model everything needed. `app/chequeos/new/page.tsx`
drops its product step. A new domain function queries recent chequeos joined
with their product-usage status. Two new pages under `app/productos/registrar/`
reuse the existing `ProductoUsoForm` component and `registrarUsoProducto`
domain function unchanged. A new reporting query and section round it out.

**Tech Stack:** Next.js 16 (App Router) + TypeScript, Supabase (Postgres +
Auth), Vitest + `@testing-library/react`, same conventions as the rest of
this codebase (see Global Constraints).

**Spec:** `docs/superpowers/specs/2026-08-23-registro-productos-design.md`

## Global Constraints

- Single location, no roles — every authenticated user can use every screen;
  "cajera"/"chequeador" are workflow descriptions, never a permission check
  (spec §2).
- `listarActivos<T>` (in `lib/domain/catalogos.ts`) already maps snake_case
  rows to camelCase domain types internally — never re-map its output, and
  never call `.select("*")` directly and cast `as T[]` (that exact bug has
  recurred four times in this codebase; `mapRowToCamelCase` from
  `lib/domain/casing.ts` is the only correct way to convert a raw row).
- Every domain function that can fail follows the established pattern:
  `if (error) throw new Error(error.message)`. Every page/component that
  calls one wraps it in try/catch and surfaces the message via an `error`
  state — never a silent swallow (this exact class of bug was fixed
  project-wide in the final review; don't reintroduce it).
- Any new submit button that triggers a Supabase write must be guarded with
  `useSubmitOnce` (`lib/forms/useSubmitOnce.ts`), matching every other submit
  button in this app.
- Any new integration test that inserts rows with a uniquely-constrained
  column (e.g. `vehiculos.placa`) must use a timestamped/unique value and a
  full `afterAll` cleanup — this project's established, repeatedly-enforced
  test-hygiene convention. Run integration tests via
  `npx dotenv -e .env.test.local -- npm test`, never plain `npm test` (which
  silently skips them with misleading "failures" from missing env vars).
- No offline mode, no WebSocket/live-push — every page reads the latest
  committed data on load, same as the rest of the app.

---

## Task 1: Seed the Product Catalog

**Files:**
- Create: `supabase/migrations/0006_seed_productos.sql`
- Test: `tests/integration/productos-seed.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: 10 active rows in `productos`, consumed by Task 4's
  `/productos/registrar/[chequeoId]` form and Task 6's usage-totals report.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/productos-seed.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

describe("seed de productos", () => {
  it("siembra los 10 productos iniciales, cada uno con su unidad de medida", async () => {
    const { data, error } = await supabase
      .from("productos")
      .select("nombre, unidad_medida, activo")
      .in("nombre", [
        "Silicón de caucho",
        "Silicón de tablero",
        "Desengrasante medio",
        "Desengrasante automotriz",
        "Jabón",
        "Shampoo",
        "Fórmula marina",
        "Papeles posapiés",
        "Restaurador de plásticos",
        "Ambientador",
      ]);

    expect(error).toBeNull();
    expect(data).toHaveLength(10);
    expect(data!.every((p) => p.activo)).toBe(true);

    const porNombre = new Map(data!.map((p) => [p.nombre, p.unidad_medida]));
    expect(porNombre.get("Shampoo")).toBe("ml");
    expect(porNombre.get("Papeles posapiés")).toBe("unidades");
    expect(porNombre.get("Ambientador")).toBe("aplicaciones");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/productos-seed.test.ts`
Expected: FAIL — `data` has length 0 (no seed exists yet).

- [ ] **Step 3: Write the seed migration**

Create `supabase/migrations/0006_seed_productos.sql`:

```sql
insert into productos (nombre, unidad_medida, stock_actual, stock_minimo) values
  ('Silicón de caucho', 'ml', 0, 0),
  ('Silicón de tablero', 'ml', 0, 0),
  ('Desengrasante medio', 'ml', 0, 0),
  ('Desengrasante automotriz', 'ml', 0, 0),
  ('Jabón', 'ml', 0, 0),
  ('Shampoo', 'ml', 0, 0),
  ('Fórmula marina', 'ml', 0, 0),
  ('Papeles posapiés', 'unidades', 0, 0),
  ('Restaurador de plásticos', 'ml', 0, 0),
  ('Ambientador', 'aplicaciones', 0, 0);
```

- [ ] **Step 4: Apply the migration and run the test**

Run: `npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/productos-seed.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the full suite to confirm no regressions**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests still passing (existing product-related tests create
their own uniquely-named rows and clean up, so they don't collide with the
seed).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0006_seed_productos.sql tests/integration/productos-seed.test.ts
git commit -m "feat: seed the 10-product catalog"
```

---

## Task 2: Remove the Product Step from the Checklist Flow

**Files:**
- Modify: `app/chequeos/new/page.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: a chequeo flow that ends at the checklist — no later task depends
  on this file exposing product-related state.

- [ ] **Step 1: Replace the page**

The current file loads `productos`, tracks `chequeoId`, and renders
`ProductoUsoForm` after the checklist succeeds. Replace its full contents
with:

```tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { crearChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { ChecklistForm } from "@/components/ChecklistForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", { tipoServicio: "" });
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden")
      .then(setPuntos)
      .catch(() => setError("No se pudieron cargar los puntos del checklist"));
  }, []);

  async function handleChecklistSubmit(items: ChequeoItemInput[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: draft.tipoServicio,
        registradoPor: user.id,
        lavadores,
        items,
      });
      clearDraft();
      // No hay página de detalle de chequeo en v1; los reportes son el lugar
      // donde el trabajo recién registrado queda reflejado. El registro de
      // productos lo hace la cajera por separado, desde /productos/registrar.
      router.push("/reportes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting: submittingChecklist, run: submitChecklistOnce } =
    useSubmitOnce(handleChecklistSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
      <div>
        <label htmlFor="tipoServicio">Tipo de servicio</label>
        <input
          id="tipoServicio"
          value={draft.tipoServicio}
          onChange={(e) => setDraft({ tipoServicio: e.target.value })}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && draft.tipoServicio && lavadores.length > 0 && (
        <ChecklistForm puntos={puntos} onSubmit={submitChecklistOnce} disabled={submittingChecklist} />
      )}
    </main>
  );
}
```

- [ ] **Step 2: Confirm nothing else imports the removed state**

Run: `npx tsc --noEmit`
Expected: clean — `registrarUsoProducto`, `ProductoUsoForm`, and `Producto`
were only used by the code just removed from this file; they're still
exported and used elsewhere (Task 4), so nothing breaks.

- [ ] **Step 3: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests still passing. (There is no dedicated test file for this
page today — the checklist/lavadores/vehiculo pickers are tested at the
component level, and this change only removes a rendering branch and a
handler.)

- [ ] **Step 4: Commit**

```bash
git add app/chequeos/new/page.tsx
git commit -m "feat: drop the product-usage step from the checker's chequeo flow"
```

---

## Task 3: Domain — List Recent Chequeos with Product Status

**Files:**
- Create: `lib/domain/registroProductos.ts`
- Test: `tests/integration/registro-productos.test.ts`

**Interfaces:**
- Consumes: `chequeos`, `vehiculos`, `uso_productos` tables (all from Task 2
  of the base plan, unchanged).
- Produces: `listarChequeosRecientes(supabase, horasAtras?): Promise<ChequeoReciente[]>`
  and the `ChequeoReciente` type — consumed by Task 4's list page.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/registro-productos.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { listarChequeosRecientes } from "@/lib/domain/registroProductos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let usuarioId: string;
let vehiculoId: string;
let productoId: string;
let chequeoReciente: string;
let chequeoConProducto: string;
let chequeoViejo: string;
const placa = `RP${Date.now()}`;

beforeAll(async () => {
  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `registro-productos-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto RP ${Date.now()}`, unidad_medida: "ml", stock_actual: 100, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const ahora = new Date();
  const hace2h = new Date(ahora.getTime() - 2 * 60 * 60 * 1000);
  const hace20h = new Date(ahora.getTime() - 20 * 60 * 60 * 1000);

  const { data: c1 } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, fecha_hora: hace2h.toISOString() })
    .select()
    .single();
  chequeoReciente = c1!.id;

  const { data: c2 } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado básico", registrado_por: usuarioId, fecha_hora: hace2h.toISOString() })
    .select()
    .single();
  chequeoConProducto = c2!.id;

  const { data: c3 } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, fecha_hora: hace20h.toISOString() })
    .select()
    .single();
  chequeoViejo = c3!.id;

  await supabase
    .from("uso_productos")
    .insert({ chequeo_id: chequeoConProducto, producto_id: productoId, cantidad: 50 });
});

afterAll(async () => {
  await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoConProducto);
  await supabase.from("chequeos").delete().in("id", [chequeoReciente, chequeoConProducto, chequeoViejo]);
  await supabase.from("productos").delete().eq("id", productoId);
  await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  await supabase.auth.admin.deleteUser(usuarioId);
});

describe("listarChequeosRecientes", () => {
  it("incluye chequeos dentro de la ventana y excluye los más viejos", async () => {
    const resultado = await listarChequeosRecientes(supabase, 12);
    const ids = resultado.map((c) => c.id);

    expect(ids).toContain(chequeoReciente);
    expect(ids).toContain(chequeoConProducto);
    expect(ids).not.toContain(chequeoViejo);
  });

  it("marca correctamente cuáles chequeos ya tienen productos registrados", async () => {
    const resultado = await listarChequeosRecientes(supabase, 12);

    const sinProductos = resultado.find((c) => c.id === chequeoReciente);
    const conProductos = resultado.find((c) => c.id === chequeoConProducto);

    expect(sinProductos?.tieneProductos).toBe(false);
    expect(conProductos?.tieneProductos).toBe(true);
    expect(conProductos?.placa).toBe(placa);
    expect(conProductos?.tipoServicio).toBe("Lavado básico");
  });

  it("ordena del más reciente al más viejo", async () => {
    const resultado = await listarChequeosRecientes(supabase, 12);
    const fechas = resultado.map((c) => new Date(c.fechaHora).getTime());
    const ordenadas = [...fechas].sort((a, b) => b - a);
    expect(fechas).toEqual(ordenadas);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/registro-productos.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/registroProductos'`

- [ ] **Step 3: Implement `listarChequeosRecientes`**

Create `lib/domain/registroProductos.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

export interface ChequeoReciente {
  id: string;
  placa: string;
  tipoServicio: string;
  fechaHora: string;
  tieneProductos: boolean;
}

interface FilaChequeoConVehiculo {
  id: string;
  tipo_servicio: string;
  fecha_hora: string;
  vehiculos: { placa: string } | null;
}

export async function listarChequeosRecientes(
  supabase: SupabaseClient,
  horasAtras: number = 12
): Promise<ChequeoReciente[]> {
  const desde = new Date(Date.now() - horasAtras * 60 * 60 * 1000).toISOString();

  const { data: chequeos, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id, tipo_servicio, fecha_hora, vehiculos(placa)")
    .gte("fecha_hora", desde)
    .order("fecha_hora", { ascending: false });
  if (chequeosError) throw new Error(chequeosError.message);

  const filas = (chequeos ?? []) as unknown as FilaChequeoConVehiculo[];
  if (filas.length === 0) return [];

  const chequeoIds = filas.map((c) => c.id);
  const { data: usos, error: usosError } = await supabase
    .from("uso_productos")
    .select("chequeo_id")
    .in("chequeo_id", chequeoIds);
  if (usosError) throw new Error(usosError.message);

  const chequeoIdsConProductos = new Set((usos ?? []).map((u) => u.chequeo_id as string));

  return filas.map((c) => ({
    id: c.id,
    placa: c.vehiculos?.placa ?? "—",
    tipoServicio: c.tipo_servicio,
    fechaHora: c.fecha_hora,
    tieneProductos: chequeoIdsConProductos.has(c.id),
  }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/registro-productos.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/domain/registroProductos.ts tests/integration/registro-productos.test.ts
git commit -m "feat: add listarChequeosRecientes domain query"
```

---

## Task 4: UI — Lista de Chequeos Recientes ("Registrar productos")

**Files:**
- Create: `app/productos/registrar/page.tsx`
- Test: `tests/unit/registrar-productos-page.test.tsx`

**Interfaces:**
- Consumes: `listarChequeosRecientes` (Task 3).
- Produces: the `/productos/registrar` route — Task 5's form page links back
  here after a successful save.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/registrar-productos-page.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/domain/registroProductos", () => ({
  listarChequeosRecientes: vi.fn().mockResolvedValue([
    {
      id: "chq-1",
      placa: "AB123CD",
      tipoServicio: "Lavado completo",
      fechaHora: "2026-08-23T10:00:00Z",
      tieneProductos: false,
    },
    {
      id: "chq-2",
      placa: "XY987ZW",
      tipoServicio: "Lavado básico",
      fechaHora: "2026-08-23T09:00:00Z",
      tieneProductos: true,
    },
  ]),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));

import RegistrarProductosPage from "@/app/productos/registrar/page";

describe("RegistrarProductosPage", () => {
  it("lista los chequeos recientes con placa, tipo de servicio y estado de productos", async () => {
    const jsx = await RegistrarProductosPage();
    render(jsx);

    expect(screen.getByText(/AB123CD/)).toBeInTheDocument();
    expect(screen.getByText(/Lavado completo/)).toBeInTheDocument();
    expect(screen.getByText(/pendiente/i)).toBeInTheDocument();

    expect(screen.getByText(/XY987ZW/)).toBeInTheDocument();
    expect(screen.getByText("✅")).toBeInTheDocument();
  });

  it("cada fila enlaza al formulario de ese chequeo", async () => {
    const jsx = await RegistrarProductosPage();
    render(jsx);

    const link = screen.getByRole("link", { name: /AB123CD/ });
    expect(link).toHaveAttribute("href", "/productos/registrar/chq-1");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/registrar-productos-page.test.tsx`
Expected: FAIL — `Cannot find module '@/app/productos/registrar/page'`

- [ ] **Step 3: Implement the page**

Create `app/productos/registrar/page.tsx`:

```tsx
import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listarChequeosRecientes } from "@/lib/domain/registroProductos";

export default async function RegistrarProductosPage() {
  const supabase = await createServerSupabaseClient();

  let chequeos: Awaited<ReturnType<typeof listarChequeosRecientes>>;
  try {
    chequeos = await listarChequeosRecientes(supabase);
  } catch {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="text-xl font-semibold">Registrar productos</h1>
        <p className="text-red-600">
          No se pudieron cargar los chequeos recientes. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Registrar productos</h1>
      <p className="text-sm text-gray-600">Chequeos de las últimas 12 horas.</p>
      {chequeos.length === 0 ? (
        <p>No hay chequeos recientes.</p>
      ) : (
        <ul className="divide-y">
          {chequeos.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <Link href={`/productos/registrar/${c.id}`} className="text-blue-600 underline">
                {c.placa} — {c.tipoServicio} —{" "}
                {new Date(c.fechaHora).toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" })}
              </Link>
              <span>{c.tieneProductos ? "✅" : "pendiente"}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/registrar-productos-page.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add app/productos/registrar/page.tsx tests/unit/registrar-productos-page.test.tsx
git commit -m "feat: add recent-chequeos list page for product registration"
```

---

## Task 5: UI — Formulario de Productos por Chequeo

**Files:**
- Create: `app/productos/registrar/[chequeoId]/page.tsx`
- Test: `tests/unit/registrar-productos-form-page.test.tsx`

**Interfaces:**
- Consumes: `ProductoUsoForm` (existing component, unchanged), `listarActivos`
  (Task 6 of the base plan), `registrarUsoProducto` (existing, unchanged).
- Produces: the `/productos/registrar/[chequeoId]` route — leaf page, no
  further consumers.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/registrar-productos-form-page.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ chequeoId: "chq-1" }),
}));

const registrarUsoProducto = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/domain/productos", () => ({
  registrarUsoProducto: (...args: unknown[]) => registrarUsoProducto(...args),
}));

vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: vi.fn().mockResolvedValue([
    { id: "prod-1", nombre: "Shampoo", unidadMedida: "ml", stockActual: 500, stockMinimo: 50, activo: true },
  ]),
}));

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import RegistrarProductosFormPage from "@/app/productos/registrar/[chequeoId]/page";

describe("RegistrarProductosFormPage", () => {
  it("carga los productos activos y permite guardar cantidades", async () => {
    render(<RegistrarProductosFormPage />);

    await waitFor(() => expect(screen.getByText(/Shampoo/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/producto/i), { target: { value: "prod-1" } });
    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: /agregar producto/i }));
    fireEvent.click(screen.getByRole("button", { name: /finalizar/i }));

    await waitFor(() =>
      expect(registrarUsoProducto).toHaveBeenCalledWith(expect.anything(), "chq-1", "prod-1", 120)
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/productos/registrar"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/registrar-productos-form-page.test.tsx`
Expected: FAIL — `Cannot find module '@/app/productos/registrar/[chequeoId]/page'`

- [ ] **Step 3: Implement the page**

Create `app/productos/registrar/[chequeoId]/page.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import type { Producto } from "@/lib/domain/types";

export default function RegistrarProductosFormPage() {
  const router = useRouter();
  const { chequeoId } = useParams<{ chequeoId: string }>();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));
  }, []);

  async function handleSubmit(usos: { productoId: string; cantidad: number }[]) {
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      for (const uso of usos) {
        if (uso.cantidad <= 0) continue;
        await registrarUsoProducto(supabase, chequeoId, uso.productoId, uso.cantidad);
      }
      router.push("/productos/registrar");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Registrar productos</h1>
      {error && <p className="text-red-600">{error}</p>}
      <ProductoUsoForm productos={productos} onSubmit={submitOnce} disabled={submitting} />
    </main>
  );
}
```

Note: `handleSubmit`'s `if (uso.cantidad <= 0) continue;` guard mirrors spec
§7 — a blank field left at 0 by the cajera is silently skipped rather than
sent to `registrarUsoProducto` (which would otherwise throw "La cantidad
debe ser mayor a cero" and abort the whole save over one untouched field).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/registrar-productos-form-page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/productos/registrar/[chequeoId]/page.tsx" tests/unit/registrar-productos-form-page.test.tsx
git commit -m "feat: add per-chequeo product registration form"
```

---

## Task 6: Reportes — Totales de Productos Usados

**Files:**
- Modify: `lib/domain/reportes.ts`
- Modify: `app/reportes/page.tsx`
- Test: `tests/integration/reportes.test.ts`

**Interfaces:**
- Consumes: `uso_productos`, `productos` tables.
- Produces: `totalesProductosUsados(supabase, desde, hasta): Promise<TotalProducto[]>`
  and the `TotalProducto` type — rendered directly by the reports page, no
  further consumers.

- [ ] **Step 1: Write the failing integration test**

Add to `tests/integration/reportes.test.ts` (same file Task 14 of the base
plan already extended — append a new `describe` block, don't touch the
existing ones):

```ts
import { totalesProductosUsados } from "@/lib/domain/reportes";
import { registrarUsoProducto } from "@/lib/domain/productos";

describe("totalesProductosUsados", () => {
  let productoId: string;
  let vehiculoId: string;
  let usuarioId: string;
  let chequeoId: string;

  beforeAll(async () => {
    const { data: producto } = await supabase
      .from("productos")
      .insert({ nombre: `Totales RP ${Date.now()}`, unidad_medida: "ml", stock_actual: 1000, stock_minimo: 0 })
      .select()
      .single();
    productoId = producto!.id;

    const { data: vehiculo } = await supabase
      .from("vehiculos")
      .insert({ placa: `TP${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
      .select()
      .single();
    vehiculoId = vehiculo!.id;

    const { data: usuario } = await supabase.auth.admin.createUser({
      email: `totales-productos-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    usuarioId = usuario!.user!.id;

    const { data: chequeo } = await supabase
      .from("chequeos")
      .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId })
      .select()
      .single();
    chequeoId = chequeo!.id;

    await registrarUsoProducto(supabase, chequeoId, productoId, 30);
    await registrarUsoProducto(supabase, chequeoId, productoId, 20);
  });

  afterAll(async () => {
    await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoId);
    await supabase.from("chequeos").delete().eq("id", chequeoId);
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
    await supabase.from("productos").delete().eq("id", productoId);
    await supabase.auth.admin.deleteUser(usuarioId);
  });

  it("suma la cantidad usada por producto dentro de la ventana de fechas", async () => {
    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const totales = await totalesProductosUsados(supabase, desde, hasta);
    const entrada = totales.find((t) => t.productoId === productoId);

    expect(entrada).toBeDefined();
    expect(entrada!.total).toBe(50);
    expect(entrada!.unidadMedida).toBe("ml");
  });

  it("excluye usos fuera de la ventana de fechas", async () => {
    const desde = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const totales = await totalesProductosUsados(supabase, desde, hasta);
    expect(totales.find((t) => t.productoId === productoId)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: FAIL — `totalesProductosUsados is not a function` (or module has no export).

- [ ] **Step 3: Implement `totalesProductosUsados`**

Add to `lib/domain/reportes.ts` (append — don't touch the existing exports).
This follows the same two-query, JS-side-join pattern already used by
`rankingFallasPorLavador` in this same file (query the date-bounded
`chequeos` ids first, then query the dependent table with `.in()`) rather
than PostgREST's embedded-resource-filter syntax (`!inner` + dotted-column
`.gte()`), which isn't used anywhere else in this codebase and isn't worth
introducing as a one-off:

```ts
export interface TotalProducto {
  productoId: string;
  nombre: string;
  unidadMedida: string;
  total: number;
}

export async function totalesProductosUsados(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<TotalProducto[]> {
  const { data: chequeosEnVentana, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id")
    .gte("fecha_hora", desde)
    .lte("fecha_hora", hasta);
  if (chequeosError) throw new Error(chequeosError.message);
  if (!chequeosEnVentana || chequeosEnVentana.length === 0) return [];

  const chequeoIds = chequeosEnVentana.map((c) => c.id as string);
  const { data: usos, error: usosError } = await supabase
    .from("uso_productos")
    .select("producto_id, cantidad")
    .in("chequeo_id", chequeoIds);
  if (usosError) throw new Error(usosError.message);
  if (!usos || usos.length === 0) return [];

  const cantidadPorProducto = new Map<string, number>();
  for (const uso of usos) {
    const actual = cantidadPorProducto.get(uso.producto_id as string) ?? 0;
    cantidadPorProducto.set(uso.producto_id as string, actual + (uso.cantidad as number));
  }

  const productoIds = [...cantidadPorProducto.keys()];
  const { data: productos, error: productosError } = await supabase
    .from("productos")
    .select("id, nombre, unidad_medida")
    .in("id", productoIds);
  if (productosError) throw new Error(productosError.message);

  return (productos ?? [])
    .map((p) => ({
      productoId: p.id as string,
      nombre: p.nombre as string,
      unidadMedida: p.unidad_medida as string,
      total: cantidadPorProducto.get(p.id as string) ?? 0,
    }))
    .sort((a, b) => b.total - a.total);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: PASS (all tests in the file, including the two new ones).

- [ ] **Step 5: Wire the new section into the reports page**

In `app/reportes/page.tsx`:

Add to the import from `@/lib/domain/reportes`:

```ts
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
  totalesProductosUsados,
} from "@/lib/domain/reportes";
```

Change the `Promise.all` block to include the new query and its destructured
result:

```tsx
let historial: Awaited<ReturnType<typeof historialFallas>>;
let ranking: Awaited<ReturnType<typeof rankingFallasPorLavador>>;
let porPunto: Awaited<ReturnType<typeof fallasPorPuntoChecklist>>;
let stockBajo: Awaited<ReturnType<typeof productosBajoStockMinimo>>;
let totalesProductos: Awaited<ReturnType<typeof totalesProductosUsados>>;
let usuarios: { id: string; email: string }[];

try {
  [historial, ranking, porPunto, stockBajo, totalesProductos] = await Promise.all([
    historialFallas(supabase, { desde: desdeISO, hasta: hastaISO }),
    rankingFallasPorLavador(supabase, desdeISO, hastaISO),
    fallasPorPuntoChecklist(supabase),
    productosBajoStockMinimo(supabase),
    totalesProductosUsados(supabase, desdeISO, hastaISO),
  ]);
```

Add a new section, placed after "Historial de fallas" and before the
"Productos bajo stock mínimo" alert block:

```tsx
<section>
  <h2 className="mb-2 text-lg font-medium">Totales de productos usados</h2>
  {totalesProductos.length === 0 ? (
    <p className="text-sm text-gray-600">Sin uso de productos registrado en este periodo.</p>
  ) : (
    <ul className="divide-y">
      {totalesProductos.map((t) => (
        <li key={t.productoId} className="py-2">
          {t.nombre}: {t.total} {t.unidadMedida}
        </li>
      ))}
    </ul>
  )}
</section>
```

- [ ] **Step 6: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add lib/domain/reportes.ts app/reportes/page.tsx tests/integration/reportes.test.ts
git commit -m "feat: add product-usage totals to the reports page"
```

---

## Task 7: Home Page — Add the "Registrar productos" Link

**Files:**
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: nothing (static link list).
- Produces: nothing further downstream.

- [ ] **Step 1: Add the new entry**

In `app/page.tsx`, add one entry to the `OPERACION` array, right after
`"Reportar falla"` and before `"Reportes"`:

```ts
const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
  { href: "/reportes", titulo: "Reportes" },
  { href: "/mantenimientos", titulo: "Historial de mantenimientos" },
  { href: "/mantenimientos/new", titulo: "Registrar mantenimiento" },
];
```

No other change to the file — `CATALOGOS` (including its existing
"Productos" entry, which still points at `/catalogos/productos` for editing
the catalog itself) is untouched.

- [ ] **Step 2: Run the full suite and build**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npm run build`
Expected: succeeds, `/productos/registrar` and
`/productos/registrar/[chequeoId]` both listed in the route table.

- [ ] **Step 3: Commit**

```bash
git add app/page.tsx
git commit -m "feat: add Registrar productos link to the home page"
```

---

## Self-Review Notes

- **Spec coverage:** §3 (seed) → Task 1. §4 (checker flow drops the step) →
  Task 2. §5 (cashier flow, both steps) → Tasks 3-5. §6 (totals report) →
  Task 6. Home-page discoverability (implied by "nuevo ítem en el menú
  principal") → Task 7. §7 (error handling: concurrent saves need no lock,
  invalid/blank quantities silently skipped) is addressed by
  `registrar_uso_producto`'s existing atomicity (unchanged) and Task 5's
  `cantidad <= 0` skip. §8 (out of scope) has no corresponding task, as
  intended.
- **Placeholder scan:** no task contains "TBD", "similar to Task N", or an
  undemonstrated "add validation" step — every step shows the literal code
  to write.
- **Type consistency:** `ChequeoReciente` (Task 3) is used as-is by Task 4;
  `TotalProducto` (Task 6) is self-contained. `ProductoUsoForm`'s existing
  `onSubmit: (usos: {productoId, cantidad}[]) => void` and `disabled?: boolean`
  props (unchanged) are consumed identically by Task 5, matching how
  `app/chequeos/new/page.tsx` used it before Task 2 removed that usage.
