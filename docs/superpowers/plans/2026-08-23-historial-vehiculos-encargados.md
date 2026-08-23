# Historial de Vehículos, Encargados, y Totales por Periodo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "Encargados" roster (like Lavadores, no login) with a
required single-select per chequeo, a selectable report period (Hoy /
Esta semana / Este mes / Este año), a new "Historial de vehículos" report
section listing every chequeo in that period with its vehículo, encargado,
lavadores, and products used, and switch "Totales de productos usados"
from its fixed 90-day window to the same selectable period.

**Architecture:** Mirrors this codebase's existing catalog+picker pattern
(Encargados = Lavadores' shape, EncargadoPicker = TipoServicioPicker's
single-select+quick-add shape, but emitting an id like VehiculoPicker
since it's a real FK). The schema change (`chequeos.encargado_id`,
required) repoints through the same `crear_chequeo` RPC this app already
funnels every chequeo creation through, so its blast radius across
existing tests is fixed in one atomic task, same as the earlier
`lavadores` roster migration. The period selector is a small client
component driving a URL search param, keeping `ReportesPage` a Server
Component (no client-side data fetching introduced).

**Tech Stack:** Next.js 16 (App Router) + TypeScript, Supabase (Postgres +
Auth), Vitest + `@testing-library/react`, same conventions as the rest of
this codebase (see Global Constraints).

**Spec:** `docs/superpowers/specs/2026-08-23-historial-vehiculos-encargados-design.md`

## Global Constraints

- Single location, no roles beyond the existing `perfiles.es_master` gate
  (unaffected by this plan).
- `listarActivos<T>` already maps snake_case rows to camelCase — never
  re-map its output, never cast raw Supabase rows `as T[]`.
- Every domain function that can fail throws `new Error(error.message)`;
  every consuming page/component wraps calls in try/catch and surfaces an
  `error` state.
- Any submit button triggering a write is guarded by `useSubmitOnce`.
- Any integration test row with a uniquely-constrained value uses a
  timestamped/unique value and full FK-safe `afterAll` cleanup (delete
  `fallas` before the `chequeo_items`/`chequeos` that reference them —
  `fallas.chequeo_item_id` has no cascade). Run integration tests via
  `npx dotenv -e .env.test.local -- npm test`, never plain `npm test`.
  This machine needs `docker.exe` added to `PATH` for `npx supabase db
  reset` to work: `export PATH="/c/Users/Usuario/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH"`.
- Every catalog table gets `enable row level security` + a single
  `authenticated_full_access` policy (`for all using (auth.role() =
  'authenticated') with check (...)`) + explicit `grant select, insert,
  update, delete ... to authenticated, service_role`.
- The "+" quick-add button on any picker uses `title`, never `aria-label`
  — an `aria-label` wins accessible-name computation over the button's
  own "+" text content and breaks `getByRole("button", { name: "+" })`
  in that picker's own test (found and fixed twice already this
  session).
- Security-definer function hardening: `set search_path = public,
  pg_temp` pinned on every `security definer` function, including the
  updated `crear_chequeo`.

---

## Task 1: Encargados — Tabla y Catálogo

**Files:**
- Create: `supabase/migrations/0014_encargados.sql`
- Modify: `lib/domain/types.ts` (add `Encargado`)
- Create: `app/catalogos/encargados/page.tsx`
- Modify: `app/page.tsx` (add the catalog link)
- Test: `tests/integration/encargados.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: the `encargados` table and `Encargado` type — consumed by
  Task 2 (`EncargadoPicker`) and Task 3 (the `chequeos.encargado_id` FK).

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/encargados.test.ts`:

```ts
import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let encargadoId: string;
const nombre = `Encargado Test ${Date.now()}`;

afterAll(async () => {
  if (encargadoId) {
    await supabase.from("encargados").delete().eq("id", encargadoId);
  }
});

describe("encargados", () => {
  it("permite crear y leer un encargado como usuario autenticado", async () => {
    const { data: inserted, error: insertError } = await supabase
      .from("encargados")
      .insert({ nombre })
      .select("id, nombre, activo")
      .single();

    expect(insertError).toBeNull();
    expect(inserted?.activo).toBe(true);
    encargadoId = inserted!.id;

    const { data: leido, error: readError } = await supabase
      .from("encargados")
      .select("nombre")
      .eq("id", encargadoId)
      .single();

    expect(readError).toBeNull();
    expect(leido?.nombre).toBe(nombre);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/encargados.test.ts`
Expected: FAIL — `relation "public.encargados" does not exist`

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/0014_encargados.sql`:

```sql
create table encargados (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table encargados enable row level security;

create policy "authenticated_full_access" on encargados
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

grant select, insert, update, delete on encargados to authenticated, service_role;
```

- [ ] **Step 4: Apply and run the test**

Run: `export PATH="/c/Users/Usuario/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH" && npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/encargados.test.ts`
Expected: PASS

- [ ] **Step 5: Add the domain type**

In `lib/domain/types.ts`, add (near `Lavador`):

```ts
export interface Encargado {
  id: string;
  nombre: string;
  activo: boolean;
}
```

- [ ] **Step 6: Add the catalog page**

Create `app/catalogos/encargados/page.tsx`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Encargado } from "@/lib/domain/types";

export default function EncargadosPage() {
  return (
    <CatalogoManager<Encargado>
      tabla="encargados"
      titulo="Encargados"
      ordenarPor="nombre"
      campos={[{ nombre: "nombre", etiqueta: "Nombre" }]}
      renderFila={(e) => e.nombre}
    />
  );
}
```

- [ ] **Step 7: Add it to the home menu**

In `app/page.tsx`, add one entry to the `CATALOGOS` array, after
`"Lavadores"`:

```ts
const CATALOGOS = [
  { href: "/catalogos/vehiculos", titulo: "Vehículos" },
  { href: "/catalogos/productos", titulo: "Productos" },
  { href: "/catalogos/equipos", titulo: "Equipos" },
  { href: "/catalogos/checklist", titulo: "Puntos del checklist" },
  { href: "/catalogos/tipos-servicio", titulo: "Tipos de servicio" },
  { href: "/catalogos/lavadores", titulo: "Lavadores" },
  { href: "/catalogos/encargados", titulo: "Encargados" },
];
```

- [ ] **Step 8: Run the full suite and build**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npm run build`
Expected: succeeds, `/catalogos/encargados` listed in the route table.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/0014_encargados.sql lib/domain/types.ts app/catalogos/encargados/page.tsx app/page.tsx tests/integration/encargados.test.ts
git commit -m "feat: add encargados roster and catalog page"
```

---

## Task 2: EncargadoPicker — Selector Único con Alta Rápida

**Files:**
- Create: `components/EncargadoPicker.tsx`
- Test: `tests/unit/encargado-picker.test.tsx`

**Interfaces:**
- Consumes: `Encargado` (Task 1), `listarActivos`/`crearItem`
  (`lib/domain/catalogos.ts`, unchanged).
- Produces: `EncargadoPicker` — a controlled single-select `<select>`
  plus inline "+" quick-add, emitting the selected encargado's **id**
  (not a name string, since `chequeos.encargado_id` is a real FK — this
  is the one difference from `TipoServicioPicker`, which emits a name
  because `chequeos.tipo_servicio` is free text). Consumed by Task 3's
  wiring into `app/chequeos/new/page.tsx`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/encargado-picker.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarActivos = vi.fn().mockResolvedValue([
  { id: "enc-1", nombre: "Carlos Ramírez", activo: true },
  { id: "enc-2", nombre: "Ana Torres", activo: true },
]);
const crearItem = vi.fn().mockResolvedValue({ id: "enc-3", nombre: "Luis Mora", activo: true });
vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: (...args: unknown[]) => listarActivos(...args),
  crearItem: (...args: unknown[]) => crearItem(...args),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import { EncargadoPicker } from "@/components/EncargadoPicker";

describe("EncargadoPicker", () => {
  it("carga los encargados activos y emite el id del seleccionado", async () => {
    const onChange = vi.fn();
    render(<EncargadoPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Carlos Ramírez")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/encargado/i), {
      target: { value: "enc-2" },
    });

    expect(onChange).toHaveBeenCalledWith("enc-2");
  });

  it("permite agregar un encargado nuevo y lo auto-selecciona por id", async () => {
    const onChange = vi.fn();
    render(<EncargadoPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Carlos Ramírez")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.change(screen.getByLabelText(/nuevo encargado/i), {
      target: { value: "Luis Mora" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() =>
      expect(crearItem).toHaveBeenCalledWith(expect.anything(), "encargados", {
        nombre: "Luis Mora",
        activo: true,
      })
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("enc-3"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/encargado-picker.test.tsx`
Expected: FAIL — `Cannot find module '@/components/EncargadoPicker'`

- [ ] **Step 3: Implement the component**

Create `components/EncargadoPicker.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem } from "@/lib/domain/catalogos";
import type { Encargado } from "@/lib/domain/types";

interface EncargadoPickerProps {
  value: string;
  onChange: (encargadoId: string) => void;
}

export function EncargadoPicker({ value, onChange }: EncargadoPickerProps) {
  const [encargados, setEncargados] = useState<Encargado[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    const supabase = createBrowserSupabaseClient();
    try {
      const data = await listarActivos<Encargado>(
        supabase.from.bind(supabase),
        "encargados",
        "nombre"
      );
      setEncargados(data);
    } catch {
      setError("No se pudieron cargar los encargados");
    }
  }

  useEffect(() => {
    // Fetch-on-mount from Supabase (an external system), the case the React
    // docs call out as a legitimate use of setState inside an effect:
    // https://react.dev/learn/you-might-not-need-an-effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, []);

  async function handleGuardarNuevo(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoNombre.trim()) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const creado = await crearItem(supabase.from.bind(supabase), "encargados", {
        nombre: nuevoNombre.trim(),
        activo: true,
      });
      await cargar();
      // crearItem's return type mirrors the inserted `valores`, but Supabase's
      // .select().single() response actually includes the DB-generated `id`.
      onChange((creado as unknown as Encargado).id);
      setNuevoNombre("");
      setAgregando(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="encargado">Encargado</label>
          <select
            id="encargado"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un encargado</option>
            {encargados.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setAgregando(!agregando)}
          className="rounded border px-3 py-2"
          title="Agregar encargado"
        >
          +
        </button>
      </div>
      {agregando && (
        <form onSubmit={handleGuardarNuevo} className="mt-2 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="nuevoEncargado">Nuevo encargado</label>
            <input
              id="nuevoEncargado"
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="mt-1 w-full rounded border p-2"
            />
          </div>
          <button type="submit" className="rounded bg-blue-600 px-3 py-2 text-white">
            Guardar
          </button>
        </form>
      )}
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/encargado-picker.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing (no other file imports this component yet).

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add components/EncargadoPicker.tsx tests/unit/encargado-picker.test.tsx
git commit -m "feat: add EncargadoPicker, a single-select roster picker with quick-add"
```

---

## Task 3: `chequeos.encargado_id` — Schema, RPC, Wiring, y Correcciones en Cascada

**Files:**
- Create: `supabase/migrations/0015_chequeo_encargado.sql`
- Modify: `lib/domain/types.ts` (`CrearChequeoInput.encargadoId`)
- Modify: `lib/domain/validation.ts` (`crearChequeoSchema`)
- Modify: `lib/domain/chequeos.ts` (RPC call)
- Modify: `app/chequeos/new/page.tsx` (wire `EncargadoPicker` in)
- Modify: `tests/integration/chequeos.test.ts`
- Modify: `tests/integration/lavadores-roster.test.ts`
- Modify: `tests/integration/reportes.test.ts`
- Modify: `tests/integration/crear-chequeo-fallas.test.ts`
- Modify: `tests/integration/registro-productos.test.ts`
- Modify: `tests/integration/productos.test.ts`

**Interfaces:**
- Consumes: `encargados` table (Task 1), `EncargadoPicker` (Task 2).
- Produces: `chequeos.encargado_id` (required FK to `encargados`) and the
  updated `crear_chequeo(p_vehiculo_id uuid, p_tipo_servicio text,
  p_registrado_por uuid, p_lavadores uuid[], p_items jsonb, p_encargado_id
  uuid, p_notas_pertenencias text default null)` signature — consumed by
  Task 4's `historialChequeos` (reads `chequeos.encargado_id` via an
  embedded `encargados(nombre)` select).

**Why this task is bigger than Tasks 1-2:** `chequeos.encargado_id`
becomes a required column, and `crear_chequeo`'s parameter list gains a
required parameter — every existing place that creates a chequeo (via
the domain function, via the raw RPC, or via a direct `chequeos` insert
in a test fixture) breaks the moment this migration lands. This task
fixes all of them in the same change, exactly like the earlier
`lavadores` roster migration (`0009_lavadores_roster.sql`) did for its
own blast radius.

- [ ] **Step 1: Write the failing integration test for the new column**

Create `tests/integration/chequeo-encargado.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearChequeo } from "@/lib/domain/chequeos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let registradorId: string;
let lavadorId: string;
let encargadoId: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `CE${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: registrador } = await supabase.auth.admin.createUser({
    email: `registrador-ce-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  registradorId = registrador!.user!.id;

  const { data: lavador } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador CE ${Date.now()}` })
    .select()
    .single();
  lavadorId = lavador!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado CE ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

afterAll(async () => {
  for (const chequeoId of createdChequeoIds) {
    await supabase.from("chequeos").delete().eq("id", chequeoId);
  }
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (lavadorId) await supabase.from("lavadores").delete().eq("id", lavadorId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
  if (registradorId) await supabase.auth.admin.deleteUser(registradorId);
});

describe("chequeos.encargado_id", () => {
  it("crear_chequeo guarda el encargado_id indicado", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorId],
      encargadoId,
      items: puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      })),
    });
    createdChequeoIds.push(chequeoId);

    const { data, error } = await supabase
      .from("chequeos")
      .select("encargado_id")
      .eq("id", chequeoId)
      .single();

    expect(error).toBeNull();
    expect(data?.encargado_id).toBe(encargadoId);
  });

  it("rechaza un chequeo sin encargado antes de llamar a la base de datos", async () => {
    await expect(
      crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: "Lavado completo",
        registradoPor: registradorId,
        lavadores: [lavadorId],
        encargadoId: "",
        items: puntoIds.map((puntoChecklistId) => ({
          puntoChecklistId,
          resultado: "excelente" as const,
        })),
      })
    ).rejects.toThrow(/encargado/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/chequeo-encargado.test.ts`
Expected: FAIL — `column "encargado_id" does not exist` (or the domain
call fails for an unrelated reason, since `CrearChequeoInput` doesn't
have `encargadoId` yet — either failure is the expected RED state; the
point of this step is confirming the test doesn't already pass).

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/0015_chequeo_encargado.sql`:

```sql
-- No production data exists yet to preserve (same assumption already
-- used by the lavadores roster migration), so this column is added
-- directly as not null, no backfill needed.
alter table chequeos add column encargado_id uuid not null references encargados(id);

drop function if exists crear_chequeo(uuid, text, uuid, uuid[], jsonb, text);

create or replace function crear_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_items jsonb,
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
  v_item jsonb;
  v_item_id uuid;
  v_descripcion_falla text;
begin
  if array_length(p_lavadores, 1) is null then
    raise exception 'Debe indicar al menos un lavador';
  end if;

  if p_encargado_id is null then
    raise exception 'Debe indicar un encargado';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe evaluar al menos un punto del checklist';
  end if;

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por, encargado_id, notas_pertenencias)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por, p_encargado_id, p_notas_pertenencias)
  returning id into v_chequeo_id;

  foreach v_lavador in array p_lavadores loop
    insert into chequeo_lavadores (chequeo_id, lavador_id)
    values (v_chequeo_id, v_lavador);
  end loop;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_descripcion_falla := v_item->>'descripcion_falla';

    if (v_item->>'resultado') = 'corregir' and coalesce(trim(v_descripcion_falla), '') = '' then
      raise exception 'Debe indicar una descripción de falla para cada punto marcado como Corregir';
    end if;

    insert into chequeo_items (chequeo_id, punto_checklist_id, resultado)
    values (
      v_chequeo_id,
      (v_item->>'punto_checklist_id')::uuid,
      (v_item->>'resultado')::resultado_checklist
    )
    returning id into v_item_id;

    if (v_item->>'resultado') = 'corregir' then
      insert into fallas (chequeo_item_id, vehiculo_id, descripcion, reportado_por, estado)
      values (v_item_id, p_vehiculo_id, v_descripcion_falla, p_registrado_por, 'abierta');
    end if;
  end loop;

  return v_chequeo_id;
end;
$$;

grant execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text)
  to authenticated, service_role;
```

- [ ] **Step 4: Update the domain layer**

In `lib/domain/types.ts`, add `encargadoId: string;` to
`CrearChequeoInput` (required, placed after `lavadores`):

```ts
export interface CrearChequeoInput {
  vehiculoId: string;
  tipoServicio: string;
  registradoPor: string;
  lavadores: string[];
  encargadoId: string;
  items: ChequeoItemInput[];
  notasPertenencias?: string;
}
```

In `lib/domain/validation.ts`, add to `crearChequeoSchema` (after
`lavadores`):

```ts
export const crearChequeoSchema = z.object({
  vehiculoId: z.string().min(1),
  tipoServicio: z.string().min(1, "El tipo de servicio es obligatorio"),
  registradoPor: z.string().min(1),
  lavadores: z.array(z.string()).min(1, "Debe indicar al menos un lavador"),
  encargadoId: z.string().min(1, "Debe indicar un encargado"),
  notasPertenencias: z.string().optional(),
  items: z
    .array(
```

(only the two new lines shown — the rest of the schema, from `items: z.array(` onward, is unchanged; do not duplicate it.)

In `lib/domain/chequeos.ts`, add `p_encargado_id: input.encargadoId` to
the `supabase.rpc("crear_chequeo", {...})` call, alongside the existing
params (exact placement doesn't matter, named-parameter call):

```ts
  const { data, error } = await supabase.rpc("crear_chequeo", {
    p_vehiculo_id: input.vehiculoId,
    p_tipo_servicio: input.tipoServicio,
    p_registrado_por: input.registradoPor,
    p_lavadores: input.lavadores,
    p_encargado_id: input.encargadoId,
    p_items: input.items.map((item) => ({
      punto_checklist_id: item.puntoChecklistId,
      resultado: item.resultado,
      descripcion_falla: item.descripcionFalla ?? null,
    })),
    p_notas_pertenencias: input.notasPertenencias ?? null,
  });
```

- [ ] **Step 5: Apply and run the new test**

Run: `export PATH="/c/Users/Usuario/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH" && npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/chequeo-encargado.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 6: Wire `EncargadoPicker` into the chequeo flow**

Replace the full contents of `app/chequeos/new/page.tsx`:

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
import { EncargadoPicker } from "@/components/EncargadoPicker";
import { ChecklistForm } from "@/components/ChecklistForm";
import { TipoServicioPicker } from "@/components/TipoServicioPicker";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", { tipoServicio: "" });
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [encargadoId, setEncargadoId] = useState("");
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden")
      .then(setPuntos)
      .catch(() => setError("No se pudieron cargar los puntos del checklist"));
  }, []);

  async function handleChecklistSubmit(items: ChequeoItemInput[], notasPertenencias?: string) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: draft.tipoServicio,
        registradoPor: user.id,
        lavadores,
        encargadoId,
        items,
        notasPertenencias,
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
      <TipoServicioPicker
        value={draft.tipoServicio}
        onChange={(nombre) => setDraft({ tipoServicio: nombre })}
      />
      <EncargadoPicker value={encargadoId} onChange={setEncargadoId} />
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && draft.tipoServicio && encargadoId && lavadores.length > 0 && (
        <ChecklistForm puntos={puntos} onSubmit={submitChecklistOnce} disabled={submittingChecklist} />
      )}
    </main>
  );
}
```

(The only changes from the previous version: the `EncargadoPicker`
import and its use, `encargadoId` state, `encargadoId` added to the
`crearChequeo` call, and `encargadoId` added to the checklist's
visibility condition — the `notasPertenencias` plumbing from the
previous feature is unchanged.)

- [ ] **Step 7: Fix `tests/integration/chequeos.test.ts`**

Read the current file first (`Read tests/integration/chequeos.test.ts`).
Add `let encargadoId: string;` at module scope, near the other `let`
declarations. In `beforeAll`, after the lavador insert block, add:

```ts
  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado CT ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;
```

In both `crearChequeo(...)` calls, add `encargadoId,` to the input
object (any position is fine). In `afterAll`, add
`if (encargadoId) { await supabase.from("encargados").delete().eq("id", encargadoId); }`
alongside the other cleanup calls, before the `deleteUser` call.

- [ ] **Step 8: Fix `tests/integration/lavadores-roster.test.ts`**

Read the current file first. Same pattern as Step 7: add
`let encargadoId: string;`, insert an `encargados` row in `beforeAll`
(after the lavador insert), add `encargadoId,` to the single
`crearChequeo(...)` call, and delete it in `afterAll` before the
`deleteUser` call.

- [ ] **Step 9: Fix `tests/integration/reportes.test.ts`**

Read the current file first — it has 3 separate `crearChequeo(...)`
calls (in the `rankingFallasPorLavador` describe, the nested "several
corregir items" describe, and the `rankingExcelenciaPorLavador` describe)
and one direct `.from("chequeos").insert(...)` (in the
`totalesProductosUsados` describe). `encargadoId` doesn't affect any of
this file's counted metrics (rankings are keyed by lavador, not
encargado), so ONE shared encargado fixture, created once in the outer
`beforeAll` and reused everywhere in the file, is sufficient — no need
to isolate it per describe block the way lavadores are isolated.

1. Add `let encargadoId: string;` at module scope (near `registradorId`).
2. In the outer `beforeAll`, after the `registrador` block, add:
   ```ts
   const { data: encargado } = await supabase
     .from("encargados")
     .insert({ nombre: `Encargado RPT ${Date.now()}` })
     .select()
     .single();
   encargadoId = encargado!.id;
   ```
3. Add `encargadoId,` to all 3 `crearChequeo(...)` calls in this file
   (the top-level describe, the nested describe, and the
   `rankingExcelenciaPorLavador` describe — all 3 reuse the single outer
   `encargadoId`, they do not need their own).
4. In the `totalesProductosUsados` describe's `beforeAll`, the direct
   insert `.from("chequeos").insert({ vehiculo_id: vehiculoId, tipo_servicio:
   "Lavado completo", registrado_por: usuarioId })` needs `encargado_id`
   added. This nested describe has its own local `vehiculoId`/`usuarioId`
   shadowing the outer ones — add a local encargado for it too, since it
   doesn't share the outer describe's fixtures:
   ```ts
   const { data: encargadoLocal } = await supabase
     .from("encargados")
     .insert({ nombre: `Encargado TP ${Date.now()}` })
     .select()
     .single();
   const encargadoIdLocal = encargadoLocal!.id;
   ```
   inserted before the `chequeo` insert in that `beforeAll`, then add
   `encargado_id: encargadoIdLocal` to the insert object. Add
   `let encargadoIdLocal: string;` at that describe's local scope (same
   scope as its own `productoId`/`vehiculoId`/`usuarioId`/`chequeoId`),
   and delete it in that describe's own `afterAll`:
   `await supabase.from("encargados").delete().eq("id", encargadoIdLocal);`
   (add this line before the `deleteUser` call in that block's `afterAll`).
5. In the outer `afterAll`, add
   `if (encargadoId) { await supabase.from("encargados").delete().eq("id", encargadoId); }`
   alongside the other cleanup, before the `deleteUser` call.

- [ ] **Step 10: Fix `tests/integration/crear-chequeo-fallas.test.ts`**

Read the current file first — it calls the `crear_chequeo` RPC directly
(not via the `crearChequeo` domain function) in 3 places, using named
parameters (`p_vehiculo_id`, `p_tipo_servicio`, etc.).

1. Add `let testEncargadoId: string;` at module scope.
2. In `beforeAll`, after the lavador insert block, add:
   ```ts
   const { data: encargadoData, error: encargadoError } = await adminClient
     .from("encargados")
     .insert({ nombre: `Encargado CCF ${Date.now()}` })
     .select("id")
     .single();
   if (encargadoError) throw encargadoError;
   testEncargadoId = encargadoData!.id;
   ```
3. Add `p_encargado_id: testEncargadoId,` to all 3 RPC call parameter
   objects.
4. In `afterAll`, add
   `if (testEncargadoId) { await adminClient.from("encargados").delete().eq("id", testEncargadoId); }`
   before the `deleteUser` call.

- [ ] **Step 11: Fix `tests/integration/registro-productos.test.ts`**

Read the current file first — it has 3 direct `.from("chequeos").insert(...)`
calls in its top-level `beforeAll` (creating `chequeoReciente`,
`chequeoConProducto`, `chequeoViejo`), all using the same
`vehiculo_id`/`registrado_por` pattern with no `encargado_id`.

1. Add a module-scoped `let encargadoId: string;` (or whatever name
   matches this file's existing `let` declaration style — check the file
   first).
2. Before the 3 chequeo inserts, add one encargado insert:
   ```ts
   const { data: encargado } = await supabase
     .from("encargados")
     .insert({ nombre: `Encargado Prod ${Date.now()}` })
     .select()
     .single();
   encargadoId = encargado!.id;
   ```
3. Add `encargado_id: encargadoId` to all 3 `.insert({...})` objects.
4. In `afterAll`, add a delete for it, ordered before the `deleteUser`
   call: `await supabase.from("encargados").delete().eq("id", encargadoId);`

- [ ] **Step 12: Fix `tests/integration/productos.test.ts`**

Read the current file first — it has one direct
`.from("chequeos").insert({ vehiculo_id: vehiculoId, tipo_servicio:
"Lavado completo", registrado_por: usuarioId })` in its `beforeAll`.

Same pattern as Step 11: add a module-scoped encargado id, insert it in
`beforeAll` before the chequeo insert, add `encargado_id: encargadoId`
to the insert, and delete it in `afterAll` before the `deleteUser` call.

- [ ] **Step 13: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing — every file touched in Steps 7-12, plus
`tests/integration/chequeo-encargado.test.ts` from Step 1, all green.

Run: `npx tsc --noEmit`
Expected: clean.

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 14: Commit**

```bash
git add supabase/migrations/0015_chequeo_encargado.sql lib/domain/types.ts lib/domain/validation.ts lib/domain/chequeos.ts app/chequeos/new/page.tsx tests/integration/chequeo-encargado.test.ts tests/integration/chequeos.test.ts tests/integration/lavadores-roster.test.ts tests/integration/reportes.test.ts tests/integration/crear-chequeo-fallas.test.ts tests/integration/registro-productos.test.ts tests/integration/productos.test.ts
git commit -m "feat: require an encargado per chequeo, wired through crear_chequeo"
```

---

## Task 4: `historialChequeos` — Función de Dominio

**Files:**
- Modify: `lib/domain/reportes.ts` (add `HistorialChequeo` + `historialChequeos`)
- Modify: `tests/integration/reportes.test.ts` (new describe block)

**Interfaces:**
- Consumes: `chequeos`, `vehiculos`, `encargados`, `chequeo_lavadores`,
  `lavadores`, `uso_productos`, `productos` (all pre-existing tables,
  plus `chequeos.encargado_id` from Task 3).
- Produces: `historialChequeos(supabase, desde, hasta):
  Promise<HistorialChequeo[]>` — consumed by Task 6's "Historial de
  vehículos" report section.

- [ ] **Step 1: Write the failing integration test**

First, add `historialChequeos` to the existing import from
`@/lib/domain/reportes` at the top of `tests/integration/reportes.test.ts`
(do not add a second, separate import statement mid-file — merge it into
the existing one):

```ts
import {
  rankingFallasPorLavador,
  productosBajoStockMinimo,
  totalesProductosUsados,
  rankingExcelenciaPorLavador,
  historialChequeos,
} from "@/lib/domain/reportes";
```

Then append this new `describe` block to the end of the file, after the
`rankingExcelenciaPorLavador` block — this file already imports
`crearChequeo` and has `supabase` at module scope, both reusable here:

```ts

describe("historialChequeos", () => {
  let vehiculoHist: string;
  let registradorHist: string;
  let lavadorHist1: string;
  let lavadorHist2: string;
  let encargadoHist: string;
  let productoHist: string;
  let chequeoHistId: string;

  beforeAll(async () => {
    const { data: vehiculo } = await supabase
      .from("vehiculos")
      .insert({ placa: `HIST${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
      .select()
      .single();
    vehiculoHist = vehiculo!.id;

    const { data: registrador } = await supabase.auth.admin.createUser({
      email: `registrador-hist-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    registradorHist = registrador!.user!.id;

    const { data: lav1 } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador Hist1 ${Date.now()}` })
      .select()
      .single();
    lavadorHist1 = lav1!.id;

    const { data: lav2 } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador Hist2 ${Date.now()}` })
      .select()
      .single();
    lavadorHist2 = lav2!.id;

    const { data: encargado } = await supabase
      .from("encargados")
      .insert({ nombre: `Encargado Hist ${Date.now()}` })
      .select()
      .single();
    encargadoHist = encargado!.id;

    const { data: producto } = await supabase
      .from("productos")
      .insert({ nombre: `Producto Hist ${Date.now()}`, unidad_medida: "ml", stock_actual: 1000, stock_minimo: 0 })
      .select()
      .single();
    productoHist = producto!.id;

    chequeoHistId = await crearChequeo(supabase, {
      vehiculoId: vehiculoHist,
      tipoServicio: "Lavado premium",
      registradoPor: registradorHist,
      lavadores: [lavadorHist1, lavadorHist2],
      encargadoId: encargadoHist,
      items: puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      })),
    });

    await registrarUsoProducto(supabase, chequeoHistId, productoHist, 15);
  });

  afterAll(async () => {
    await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoHistId);
    await supabase.from("chequeos").delete().eq("id", chequeoHistId);
    if (vehiculoHist) await supabase.from("vehiculos").delete().eq("id", vehiculoHist);
    if (lavadorHist1) await supabase.from("lavadores").delete().eq("id", lavadorHist1);
    if (lavadorHist2) await supabase.from("lavadores").delete().eq("id", lavadorHist2);
    if (encargadoHist) await supabase.from("encargados").delete().eq("id", encargadoHist);
    if (productoHist) await supabase.from("productos").delete().eq("id", productoHist);
    if (registradorHist) await supabase.auth.admin.deleteUser(registradorHist);
  });

  it("trae vehículo, encargado, lavadores, y productos usados de cada chequeo en el rango", async () => {
    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const historial = await historialChequeos(supabase, desde, hasta);
    const fila = historial.find((h) => h.id === chequeoHistId);

    expect(fila).toBeDefined();
    expect(fila!.tipoServicio).toBe("Lavado premium");
    expect(fila!.vehiculo.placa).toContain("HIST");
    expect(fila!.encargadoNombre).toContain("Encargado Hist");
    expect(fila!.lavadoresNombres).toHaveLength(2);
    expect(fila!.lavadoresNombres.some((n) => n.includes("Lavador Hist1"))).toBe(true);
    expect(fila!.lavadoresNombres.some((n) => n.includes("Lavador Hist2"))).toBe(true);
    expect(fila!.productos).toHaveLength(1);
    expect(fila!.productos[0].cantidad).toBe(15);
    expect(fila!.productos[0].unidadMedida).toBe("ml");
  });

  it("excluye chequeos fuera del rango de fechas", async () => {
    const desde = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const historial = await historialChequeos(supabase, desde, hasta);
    expect(historial.find((h) => h.id === chequeoHistId)).toBeUndefined();
  });
});
```

Note: the `lavadoresNombres` assertion above checks length + substring
membership rather than exact array equality, because `crearChequeo`'s
`lavadores` insert order isn't guaranteed to match query return order —
this avoids a flaky exact-array-order comparison.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: FAIL — `historialChequeos is not a function`

- [ ] **Step 3: Implement `historialChequeos`**

Append to `lib/domain/reportes.ts` (after `rankingExcelenciaPorLavador`):

```ts
export interface HistorialChequeo {
  id: string;
  fecha: string;
  vehiculo: { placa: string; marcaModelo: string };
  tipoServicio: string;
  encargadoNombre: string;
  lavadoresNombres: string[];
  productos: { nombre: string; cantidad: number; unidadMedida: string }[];
}

interface FilaHistorialChequeo {
  id: string;
  fecha_hora: string;
  tipo_servicio: string;
  vehiculos: { placa: string; marca_modelo: string } | null;
  encargados: { nombre: string } | null;
  chequeo_lavadores: { lavadores: { nombre: string } | null }[];
  uso_productos: {
    cantidad: number;
    productos: { nombre: string; unidad_medida: string } | null;
  }[];
}

export async function historialChequeos(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<HistorialChequeo[]> {
  const { data, error } = await supabase
    .from("chequeos")
    .select(
      `id, fecha_hora, tipo_servicio,
       vehiculos(placa, marca_modelo),
       encargados(nombre),
       chequeo_lavadores(lavadores(nombre)),
       uso_productos(cantidad, productos(nombre, unidad_medida))`
    )
    .gte("fecha_hora", desde)
    .lte("fecha_hora", hasta)
    .order("fecha_hora", { ascending: false });
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as FilaHistorialChequeo[]).map((fila) => ({
    id: fila.id,
    fecha: fila.fecha_hora,
    vehiculo: {
      placa: fila.vehiculos?.placa ?? "",
      marcaModelo: fila.vehiculos?.marca_modelo ?? "",
    },
    tipoServicio: fila.tipo_servicio,
    encargadoNombre: fila.encargados?.nombre ?? "",
    lavadoresNombres: fila.chequeo_lavadores
      .map((cl) => cl.lavadores?.nombre)
      .filter((n): n is string => Boolean(n)),
    productos: fila.uso_productos
      .filter((up) => up.productos)
      .map((up) => ({
        nombre: up.productos!.nombre,
        cantidad: up.cantidad,
        unidadMedida: up.productos!.unidad_medida,
      })),
  }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: PASS (all tests in the file, including the two new ones). If
the embedded-select syntax needs adjusting (PostgREST's exact embed
syntax can be sensitive to relationship naming when a table has more
than one FK to another table — `chequeos` has exactly one FK each to
`vehiculos` and `encargados`, so this should resolve unambiguously, but
if PostgREST reports an "ambiguous relationship" or "could not find
relationship" error, read the actual error message — it names the exact
disambiguation hint needed, typically `vehiculos!chequeos_vehiculo_id_fkey(...)`
syntax — and adjust the select string accordingly).

- [ ] **Step 5: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add lib/domain/reportes.ts tests/integration/reportes.test.ts
git commit -m "feat: add historialChequeos, joining vehiculo/encargado/lavadores/productos per chequeo"
```

---

## Task 5: `calcularRangoPeriodo` + `PeriodoSelector`

**Files:**
- Create: `lib/domain/periodo.ts`
- Test: `tests/unit/periodo.test.ts`
- Create: `components/PeriodoSelector.tsx`
- Test: `tests/unit/periodo-selector.test.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: `calcularRangoPeriodo(periodo: string, ahora?: Date): {
  desde: string; hasta: string }` and `PeriodoSelector` (a client
  component rendering 4 links/buttons that navigate `?periodo=...`) —
  both consumed by Task 6's `app/reportes/page.tsx` wiring.

- [ ] **Step 1: Write the failing test for `calcularRangoPeriodo`**

Create `tests/unit/periodo.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";

describe("calcularRangoPeriodo", () => {
  it("hoy: desde las 00:00 de hoy hasta ahora", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde, hasta } = calcularRangoPeriodo("hoy", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-08-23T00:00:00").toISOString());
    expect(new Date(hasta).toISOString()).toBe(ahora.toISOString());
  });

  it("semana: desde el lunes 00:00 de esta semana hasta ahora", () => {
    // 2026-08-23 es domingo; el lunes de esa semana es 2026-08-17.
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde } = calcularRangoPeriodo("semana", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-08-17T00:00:00").toISOString());
  });

  it("mes: desde el día 1 00:00 de este mes hasta ahora", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde } = calcularRangoPeriodo("mes", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-08-01T00:00:00").toISOString());
  });

  it("anio: desde el 1 de enero 00:00 de este año hasta ahora", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde } = calcularRangoPeriodo("anio", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-01-01T00:00:00").toISOString());
  });

  it("un valor desconocido cae al mismo cálculo que 'mes'", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde: desdeDesconocido } = calcularRangoPeriodo("no-existe", ahora);
    const { desde: desdeMes } = calcularRangoPeriodo("mes", ahora);

    expect(desdeDesconocido).toBe(desdeMes);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/periodo.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/periodo'`

- [ ] **Step 3: Implement `calcularRangoPeriodo`**

Create `lib/domain/periodo.ts`:

```ts
export type Periodo = "hoy" | "semana" | "mes" | "anio";

export function calcularRangoPeriodo(
  periodo: string,
  ahora: Date = new Date()
): { desde: string; hasta: string } {
  const desde = new Date(ahora);

  switch (periodo) {
    case "hoy":
      desde.setHours(0, 0, 0, 0);
      break;
    case "semana": {
      const dia = ahora.getDay();
      const diasDesdeElLunes = dia === 0 ? 6 : dia - 1;
      desde.setDate(ahora.getDate() - diasDesdeElLunes);
      desde.setHours(0, 0, 0, 0);
      break;
    }
    case "anio":
      desde.setMonth(0, 1);
      desde.setHours(0, 0, 0, 0);
      break;
    case "mes":
    default:
      desde.setDate(1);
      desde.setHours(0, 0, 0, 0);
      break;
  }

  return { desde: desde.toISOString(), hasta: ahora.toISOString() };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/periodo.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Write the failing test for `PeriodoSelector`**

Create `tests/unit/periodo-selector.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("periodo=semana"),
}));

import { PeriodoSelector } from "@/components/PeriodoSelector";

describe("PeriodoSelector", () => {
  it("marca el periodo activo según la URL actual", () => {
    render(<PeriodoSelector />);
    expect(screen.getByRole("button", { name: /esta semana/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: /^hoy$/i })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("navega actualizando el query param periodo al hacer clic", () => {
    render(<PeriodoSelector />);
    fireEvent.click(screen.getByRole("button", { name: /este año/i }));
    expect(push).toHaveBeenCalledWith("/reportes?periodo=anio");
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test -- tests/unit/periodo-selector.test.tsx`
Expected: FAIL — `Cannot find module '@/components/PeriodoSelector'`

- [ ] **Step 7: Implement `PeriodoSelector`**

Create `components/PeriodoSelector.tsx`:

```tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";

const OPCIONES: { valor: string; etiqueta: string }[] = [
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "semana", etiqueta: "Esta semana" },
  { valor: "mes", etiqueta: "Este mes" },
  { valor: "anio", etiqueta: "Este año" },
];

export function PeriodoSelector() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodoActivo = searchParams.get("periodo") ?? "mes";

  return (
    <div className="flex gap-2">
      {OPCIONES.map((op) => (
        <button
          key={op.valor}
          type="button"
          aria-pressed={op.valor === periodoActivo}
          onClick={() => router.push(`/reportes?periodo=${op.valor}`)}
          className={
            op.valor === periodoActivo
              ? "rounded bg-blue-600 px-3 py-1 text-white"
              : "rounded border px-3 py-1"
          }
        >
          {op.etiqueta}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test -- tests/unit/periodo-selector.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 9: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 10: Commit**

```bash
git add lib/domain/periodo.ts tests/unit/periodo.test.ts components/PeriodoSelector.tsx tests/unit/periodo-selector.test.tsx
git commit -m "feat: add calcularRangoPeriodo and a period selector for reports"
```

---

## Task 6: Reportes — Historial de Vehículos + Totales por Periodo

**Files:**
- Modify: `app/reportes/page.tsx`

**Interfaces:**
- Consumes: `historialChequeos` (Task 4), `calcularRangoPeriodo` +
  `PeriodoSelector` (Task 5).
- Produces: nothing further consumes this — final integration task.

- [ ] **Step 1: Replace `app/reportes/page.tsx`**

This file's current content has been verified (confirmed by reading it
directly, at the state left by the previous plan's Tasks 7/12 and their
fix rounds). Replace its full contents:

```tsx
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
  totalesProductosUsados,
  rankingExcelenciaPorLavador,
  historialChequeos,
} from "@/lib/domain/reportes";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";
import { RankingLavadores } from "@/components/RankingLavadores";
import { ExportButtons } from "@/components/ExportButtons";
import { PeriodoSelector } from "@/components/PeriodoSelector";

// Default reporting window for the fixed-window sections below. The
// ranking's .in() fan-out over falla ids is a hard PostgREST URL-length
// ceiling (not merely a slow query) once the table grows past a few
// thousand rows. A real date-filter UI for these sections is future work
// — "Historial de vehículos" and "Totales de productos usados" already
// have one, via PeriodoSelector.
const DIAS_VENTANA_REPORTE = 90;

export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const { periodo } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const hasta = new Date();
  const desde = new Date(hasta.getTime() - DIAS_VENTANA_REPORTE * 24 * 60 * 60 * 1000);
  const desdeISO = desde.toISOString();
  const hastaISO = hasta.toISOString();

  const { desde: desdePeriodoISO, hasta: hastaPeriodoISO } = calcularRangoPeriodo(periodo ?? "mes");

  let historial: Awaited<ReturnType<typeof historialFallas>>;
  let ranking: Awaited<ReturnType<typeof rankingFallasPorLavador>>;
  let porPunto: Awaited<ReturnType<typeof fallasPorPuntoChecklist>>;
  let stockBajo: Awaited<ReturnType<typeof productosBajoStockMinimo>>;
  let totalesProductos: Awaited<ReturnType<typeof totalesProductosUsados>>;
  let rankingExcelencia: Awaited<ReturnType<typeof rankingExcelenciaPorLavador>>;
  let historialVehiculos: Awaited<ReturnType<typeof historialChequeos>>;
  let lavadoresData: { id: string; nombre: string }[];

  // Server Component: an unhandled throw from any of these queries would
  // 500 the whole page. There is no error.tsx boundary in this app, so degrade
  // inline instead.
  try {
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

    const { data, error: lavadoresError } = await supabase
      .from("lavadores")
      .select("id, nombre");
    if (lavadoresError) throw new Error(lavadoresError.message);
    lavadoresData = data ?? [];
  } catch {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <h1 className="text-xl font-semibold">Reportes</h1>
        <p className="text-red-600">
          No se pudieron cargar los reportes. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  const nombrePorLavadorId = new Map(lavadoresData.map((l) => [l.id, l.nombre as string]));
  const rankingConNombre = ranking.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.total,
  }));
  const rankingExcelenciaConNombre = rankingExcelencia.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.total,
  }));

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4">
      <h1 className="text-xl font-semibold">Reportes</h1>

      <PeriodoSelector />

      <section>
        <h2 className="mb-2 text-lg font-medium">Historial de vehículos</h2>
        {historialVehiculos.length === 0 ? (
          <p className="text-sm text-gray-600">Sin chequeos registrados en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="pr-4">Fecha</th>
                  <th className="pr-4">Vehículo</th>
                  <th className="pr-4">Tipo de servicio</th>
                  <th className="pr-4">Encargado</th>
                  <th className="pr-4">Lavadores</th>
                  <th>Productos usados</th>
                </tr>
              </thead>
              <tbody>
                {historialVehiculos.map((h) => (
                  <tr key={h.id} className="border-t">
                    <td className="pr-4 py-1">{new Date(h.fecha).toLocaleString("es-VE")}</td>
                    <td className="pr-4 py-1">
                      {h.vehiculo.placa} — {h.vehiculo.marcaModelo}
                    </td>
                    <td className="pr-4 py-1">{h.tipoServicio}</td>
                    <td className="pr-4 py-1">{h.encargadoNombre}</td>
                    <td className="pr-4 py-1">{h.lavadoresNombres.join(", ")}</td>
                    <td className="py-1">
                      {h.productos.length === 0
                        ? "—"
                        : h.productos
                            .map((p) => `${p.nombre} (${p.cantidad} ${p.unidadMedida})`)
                            .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-sm text-gray-600">
        Las secciones de abajo muestran los últimos {DIAS_VENTANA_REPORTE} días,
        excepto &ldquo;Totales de productos usados&rdquo;, que usa el periodo
        elegido arriba.
      </p>

      <section>
        <h2 className="mb-2 text-lg font-medium">Ranking de fallas por lavador</h2>
        <RankingLavadores ranking={rankingConNombre} />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Mejor lavador (más Excelente)</h2>
        <RankingLavadores ranking={rankingExcelenciaConNombre} columnaTotal="Excelentes" />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Fallas más frecuentes por punto</h2>
        <ul>
          {porPunto.map((p) => (
            <li key={p.punto}>
              {p.punto}: {p.total}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Historial de fallas</h2>
        <ExportButtons fallas={historial} />
        <ul className="divide-y">
          {historial.map((f) => (
            <li key={f.id} className="py-2">
              {new Date(f.fecha).toLocaleDateString("es-VE")} — {f.descripcion} ({f.estado})
            </li>
          ))}
        </ul>
      </section>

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

      {stockBajo.length > 0 && (
        <section className="rounded border border-yellow-400 bg-yellow-50 p-3">
          <h2 className="mb-2 text-lg font-medium">Productos bajo stock mínimo</h2>
          <ul>
            {stockBajo.map((p) => (
              <li key={p.id}>
                {p.nombre}: {p.stockActual} {p.unidadMedida} (mínimo {p.stockMinimo})
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
```

- [ ] **Step 2: Run the full suite and build**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 3: Commit**

```bash
git add app/reportes/page.tsx
git commit -m "feat: add historial de vehiculos and switch totales de productos to the period selector"
```

---

## Self-Review Notes

- **Spec coverage:** §3.1/§3.2/§3.3 (encargados table + chequeos.encargado_id
  + RPC) → Task 3. §4.1/§4.2/§4.3 (catalog page, picker, wiring into
  chequeo flow) → Tasks 1, 2, 3. §4.4 (period selector) → Task 5. §4.5
  (historial de vehículos section) → Task 6. §4.6 (totales por periodo)
  → Task 6. §5 (`historialChequeos`) → Task 4. §6 (errores y casos
  límite — empty state, shared error catch) → Task 6. §7 (fuera de
  alcance) has no corresponding task, as intended.
- **Placeholder scan:** no task contains "TBD" or an undemonstrated "add
  validation" step. Task 3's Steps 7-12 instruct "read the current file
  first" for test files touched by multiple prior tasks across earlier
  plans this session, rather than assuming a specific historical version
  — this mirrors the same pattern used successfully in the previous
  plan's Task 4, and each instruction is specific about exactly what to
  add/change, not just "update accordingly." Task 6's `app/reportes/page.tsx`
  change is instead given as a full verified-content replacement (its
  current state was read directly during planning), since the file is
  small enough that a full replacement is clearer and less error-prone
  than fragmented instructions.
- **Type consistency:** `Encargado` (Task 1) is used identically in
  Tasks 2, 3. `CrearChequeoInput.encargadoId` (Task 3) is consumed
  identically by `app/chequeos/new/page.tsx`'s wiring in the same task.
  `HistorialChequeo` (Task 4) fields (`id`, `fecha`, `vehiculo`,
  `tipoServicio`, `encargadoNombre`, `lavadoresNombres`, `productos`) are
  used with matching names in Task 6's JSX. `calcularRangoPeriodo`'s
  return shape (`{desde, hasta}`, both ISO strings) matches how Task 6
  destructures it (`desdePeriodoISO`/`hastaPeriodoISO`).
