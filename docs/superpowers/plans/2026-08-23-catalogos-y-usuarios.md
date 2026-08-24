# Catálogos, Roster de Lavadores y Usuario Master — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a color field to vehículos, convert "tipo de servicio" and
"lavadores" from free text / login accounts into proper catalogs with
quick-add, introduce a single "master" user who can create new access
accounts, and add a "mejor lavador" report alongside the existing failure
ranking.

**Architecture:** Five mostly-independent pieces sharing the existing
catalog patterns (`CatalogoManager`, `listarActivos`/`crearItem`) and the
existing "picker with inline quick-add" shape this codebase already has
zero instances of yet (introduced here for tipos_servicio and lavadores).
The lavadores change repoints a foreign key from `auth.users` to a new
`lavadores` table, which has a real, traced blast radius across three
existing integration test files — Task 4 below is scoped to include all of
it, not just the schema. User creation runs through a Next.js Route
Handler using the service-role key server-side only, gated on a new
`perfiles.es_master` flag — the first departure from this app's "no
roles" rule, deliberately narrow.

**Tech Stack:** Next.js 16 (App Router) + TypeScript, Supabase (Postgres +
Auth), Vitest + `@testing-library/react`, same conventions as the rest of
this codebase (see Global Constraints).

**Spec:** `docs/superpowers/specs/2026-08-23-catalogos-y-usuarios-design.md`

## Global Constraints

- Single location, no roles — **with one deliberate, narrow exception**:
  `perfiles.es_master` gates exactly one action (creating a new access
  account) and nothing else. Every other table/action stays identical
  across all authenticated users (spec §2).
- `listarActivos<T>` already maps snake_case rows to camelCase internally
  — never re-map its output, never call `.select("*")` + `as T[]` directly.
- Every domain function that can fail throws `new Error(error.message)`;
  every consuming page/component wraps calls in try/catch and surfaces an
  `error` state.
- Any submit button triggering a write is guarded by `useSubmitOnce`
  (`lib/forms/useSubmitOnce.ts`).
- Any integration test row with a uniquely-constrained value uses a
  timestamped/unique value and full FK-safe `afterAll` cleanup. Run
  integration tests via `npx dotenv -e .env.test.local -- npm test`, never
  plain `npm test`.
- The `SUPABASE_SERVICE_ROLE_KEY` (server-only, for Task 10) must never be
  read from a `NEXT_PUBLIC_*` env var and must never be sent to or used in
  any client component.
- No offline mode, no WebSocket/live-push.

---

## Task 1: Vehículo — Campo Color

**Files:**
- Create: `supabase/migrations/0007_vehiculo_color.sql`
- Modify: `lib/domain/types.ts` (`Vehiculo` interface)
- Modify: `app/catalogos/vehiculos/page.tsx`
- Test: `tests/integration/vehiculo-color.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `Vehiculo.color: string` — no other task in this plan depends
  on it, but it's part of the shared `Vehiculo` type every existing
  consumer (`VehiculoPicker`, `crearChequeo` callers, etc.) already
  imports, so it must not break their existing field usage.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/vehiculo-color.test.ts`:

```ts
import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;

afterAll(async () => {
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
});

describe("vehiculos.color", () => {
  it("acepta y devuelve un color al crear un vehículo", async () => {
    const { data, error } = await supabase
      .from("vehiculos")
      .insert({
        placa: `CL${Date.now()}`,
        marca_modelo: "Test Motors",
        tipo: "sedan",
        color: "Rojo",
      })
      .select("id, color")
      .single();

    expect(error).toBeNull();
    expect(data?.color).toBe("Rojo");
    vehiculoId = data!.id;
  });

  it("una fila existente sin color explícito no falla (default vacío)", async () => {
    const placa = `CL2${Date.now()}`;
    const { data, error } = await supabase
      .from("vehiculos")
      .insert({ placa, marca_modelo: "Test Motors", tipo: "sedan" })
      .select("id, color")
      .single();

    expect(error).toBeNull();
    expect(data?.color).toBe("");
    if (data?.id) await supabase.from("vehiculos").delete().eq("id", data.id);
  });
});
```

Note: `vehiculoId` is captured directly from the insert's own response
(`data!.id`) — do not re-query by `placa` to find it, since a second
`Date.now()` call at query time won't match the value used at insert
time and the lookup would silently return nothing, leaking the row.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/vehiculo-color.test.ts`
Expected: FAIL — `column "color" of relation "vehiculos" does not exist`

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/0007_vehiculo_color.sql`:

```sql
alter table vehiculos add column color text not null default '';
```

- [ ] **Step 4: Apply and run the test**

Run: `npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/vehiculo-color.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Add `color` to the domain type**

In `lib/domain/types.ts`, modify the `Vehiculo` interface:

```ts
export interface Vehiculo {
  id: string;
  placa: string;
  marcaModelo: string;
  tipo: string;
  color: string;
  activo: boolean;
}
```

- [ ] **Step 6: Add the field to the vehículos catalog form**

Modify `app/catalogos/vehiculos/page.tsx` — add one entry to `campos`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Vehiculo } from "@/lib/domain/types";

export default function VehiculosPage() {
  return (
    <CatalogoManager<Vehiculo>
      tabla="vehiculos"
      titulo="Vehículos"
      ordenarPor="placa"
      campos={[
        { nombre: "placa", etiqueta: "Placa" },
        { nombre: "marca_modelo", etiqueta: "Marca / Modelo" },
        { nombre: "tipo", etiqueta: "Tipo" },
        { nombre: "color", etiqueta: "Color" },
      ]}
      renderFila={(v) => `${v.placa} — ${v.marcaModelo} (${v.color})`}
    />
  );
}
```

- [ ] **Step 7: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing (existing `Vehiculo`-typed code doesn't destructure
`color` anywhere yet, so nothing else can break from an added optional
field usage — but the type is no longer optional, so `npx tsc --noEmit`
must also stay clean; it will, since nothing constructs a `Vehiculo` object
literal by hand outside `mapRowToCamelCase`, which is generic and doesn't
enumerate fields).

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0007_vehiculo_color.sql lib/domain/types.ts app/catalogos/vehiculos/page.tsx tests/integration/vehiculo-color.test.ts
git commit -m "feat: add color field to vehiculos"
```

---

## Task 2: Tipos de Servicio — Tabla y Catálogo

**Files:**
- Create: `supabase/migrations/0008_tipos_servicio.sql`
- Modify: `lib/domain/types.ts` (add `TipoServicio`)
- Create: `app/catalogos/tipos-servicio/page.tsx`
- Test: `tests/integration/tipos-servicio.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: the `tipos_servicio` table and `TipoServicio` type — consumed
  by Task 3's picker component. `chequeos.tipo_servicio` itself does NOT
  change (stays `text`) — this catalog is a controlled vocabulary the UI
  sources text from, not a foreign key.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/tipos-servicio.test.ts`:

```ts
import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let tipoId: string;
const nombre = `Lavado Test ${Date.now()}`;

afterAll(async () => {
  if (tipoId) {
    await supabase.from("tipos_servicio").delete().eq("id", tipoId);
  }
});

describe("tipos_servicio", () => {
  it("permite crear y leer un tipo de servicio como usuario autenticado", async () => {
    const { data: inserted, error: insertError } = await supabase
      .from("tipos_servicio")
      .insert({ nombre })
      .select("id, nombre, activo")
      .single();

    expect(insertError).toBeNull();
    expect(inserted?.activo).toBe(true);
    tipoId = inserted!.id;

    const { data: leido, error: readError } = await supabase
      .from("tipos_servicio")
      .select("nombre")
      .eq("id", tipoId)
      .single();

    expect(readError).toBeNull();
    expect(leido?.nombre).toBe(nombre);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/tipos-servicio.test.ts`
Expected: FAIL — `relation "public.tipos_servicio" does not exist`

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/0008_tipos_servicio.sql`:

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

- [ ] **Step 4: Apply and run the test**

Run: `npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/tipos-servicio.test.ts`
Expected: PASS

- [ ] **Step 5: Add the domain type**

In `lib/domain/types.ts`, add (near `PuntoChecklist`):

```ts
export interface TipoServicio {
  id: string;
  nombre: string;
  activo: boolean;
}
```

- [ ] **Step 6: Add the catalog page**

Create `app/catalogos/tipos-servicio/page.tsx`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { TipoServicio } from "@/lib/domain/types";

export default function TiposServicioPage() {
  return (
    <CatalogoManager<TipoServicio>
      tabla="tipos_servicio"
      titulo="Tipos de servicio"
      ordenarPor="nombre"
      campos={[{ nombre: "nombre", etiqueta: "Nombre" }]}
      renderFila={(t) => t.nombre}
    />
  );
}
```

- [ ] **Step 7: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0008_tipos_servicio.sql lib/domain/types.ts app/catalogos/tipos-servicio/page.tsx tests/integration/tipos-servicio.test.ts
git commit -m "feat: add tipos_servicio catalog"
```

---

## Task 3: Selector de Tipo de Servicio con Alta Rápida

**Files:**
- Create: `components/TipoServicioPicker.tsx`
- Modify: `app/chequeos/new/page.tsx`
- Test: `tests/unit/tipo-servicio-picker.test.tsx`

**Interfaces:**
- Consumes: `TipoServicio` (Task 2), `listarActivos`/`crearItem`
  (`lib/domain/catalogos.ts`, unchanged).
- Produces: `TipoServicioPicker` — a controlled `<select>` plus inline
  "add new" affordance, emitting the selected tipo's `nombre` string (not
  its id) via `onChange`, since `chequeos.tipo_servicio` stores text.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/tipo-servicio-picker.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarActivos = vi.fn().mockResolvedValue([
  { id: "ts-1", nombre: "Lavado completo", activo: true },
  { id: "ts-2", nombre: "Lavado básico", activo: true },
]);
const crearItem = vi.fn().mockResolvedValue({ id: "ts-3", nombre: "Encerado", activo: true });
vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: (...args: unknown[]) => listarActivos(...args),
  crearItem: (...args: unknown[]) => crearItem(...args),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import { TipoServicioPicker } from "@/components/TipoServicioPicker";

describe("TipoServicioPicker", () => {
  it("carga los tipos activos y permite seleccionar uno", async () => {
    const onChange = vi.fn();
    render(<TipoServicioPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Lavado completo")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/tipo de servicio/i), {
      target: { value: "Lavado básico" },
    });

    expect(onChange).toHaveBeenCalledWith("Lavado básico");
  });

  it("permite agregar un tipo nuevo sin salir de la pantalla", async () => {
    const onChange = vi.fn();
    render(<TipoServicioPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Lavado completo")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.change(screen.getByLabelText(/nuevo tipo de servicio/i), {
      target: { value: "Encerado" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() =>
      expect(crearItem).toHaveBeenCalledWith(expect.anything(), "tipos_servicio", {
        nombre: "Encerado",
        activo: true,
      })
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("Encerado"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/tipo-servicio-picker.test.tsx`
Expected: FAIL — `Cannot find module '@/components/TipoServicioPicker'`

- [ ] **Step 3: Implement the component**

Create `components/TipoServicioPicker.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem } from "@/lib/domain/catalogos";
import type { TipoServicio } from "@/lib/domain/types";

interface TipoServicioPickerProps {
  value: string;
  onChange: (nombre: string) => void;
}

export function TipoServicioPicker({ value, onChange }: TipoServicioPickerProps) {
  const [tipos, setTipos] = useState<TipoServicio[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    const supabase = createBrowserSupabaseClient();
    try {
      const data = await listarActivos<TipoServicio>(
        supabase.from.bind(supabase),
        "tipos_servicio",
        "nombre"
      );
      setTipos(data);
    } catch {
      setError("No se pudieron cargar los tipos de servicio");
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function handleGuardarNuevo(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoNombre.trim()) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const creado = await crearItem(supabase.from.bind(supabase), "tipos_servicio", {
        nombre: nuevoNombre.trim(),
        activo: true,
      });
      await cargar();
      onChange(creado.nombre as string);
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
          <label htmlFor="tipoServicio">Tipo de servicio</label>
          <select
            id="tipoServicio"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un tipo de servicio</option>
            {tipos.map((t) => (
              <option key={t.id} value={t.nombre}>
                {t.nombre}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setAgregando(!agregando)}
          className="rounded border px-3 py-2"
          aria-label="Agregar tipo de servicio"
        >
          +
        </button>
      </div>
      {agregando && (
        <form onSubmit={handleGuardarNuevo} className="mt-2 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="nuevoTipoServicio">Nuevo tipo de servicio</label>
            <input
              id="nuevoTipoServicio"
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

Run: `npm test -- tests/unit/tipo-servicio-picker.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Wire it into the chequeo flow**

In `app/chequeos/new/page.tsx`, replace the plain `<input>` for tipo de
servicio with `TipoServicioPicker`. Full replacement content for this
file:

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
      <TipoServicioPicker
        value={draft.tipoServicio}
        onChange={(nombre) => setDraft({ tipoServicio: nombre })}
      />
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && draft.tipoServicio && lavadores.length > 0 && (
        <ChecklistForm puntos={puntos} onSubmit={submitChecklistOnce} disabled={submittingChecklist} />
      )}
    </main>
  );
}
```

(The only change from the previous version of this file is the
`tipoServicio` `<div>`/`<input>` block replaced by `<TipoServicioPicker
... />`, and the new import — everything else, including `useDraft`
usage and `handleChecklistSubmit`, is unchanged.)

- [ ] **Step 6: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add components/TipoServicioPicker.tsx app/chequeos/new/page.tsx tests/unit/tipo-servicio-picker.test.tsx
git commit -m "feat: replace free-text tipo de servicio with a picker + quick-add"
```

---

## Task 4: Lavadores — Roster, RPC, y Correcciones en Cascada

**Files:**
- Create: `supabase/migrations/0009_lavadores_roster.sql`
- Modify: `lib/domain/types.ts` (add `Lavador`)
- Modify: `lib/domain/reportes.ts` (column rename only, see Step 5)
- Modify: `tests/integration/chequeos.test.ts`
- Modify: `tests/integration/crear-chequeo-fallas.test.ts`
- Modify: `tests/integration/reportes.test.ts`
- Test: `tests/integration/lavadores-roster.test.ts` (new)

**Interfaces:**
- Consumes: nothing new.
- Produces: the `lavadores` table and `Lavador` type (consumed by Tasks 5
  and 6), and `chequeo_lavadores.lavador_id` (replacing `.usuario_id`) as
  the column every later lavador-related query reads.

**Why this task is bigger than the others:** `chequeo_lavadores` today
references `auth.users(id)`, and `crearChequeo`'s `lavadores` parameter is
populated with real login-account ids in three existing integration test
files. Repointing the foreign key to a new `lavadores` table breaks those
three files (FK violations, or a renamed column they select by name) the
moment this migration lands — this task fixes all of them as part of the
same change, so the suite stays green when it's done. This task does
**not** rename `rankingFallasPorLavador`'s external return shape
(`{usuarioId, totalFallas}` stays as-is) or touch `RankingLavadores`/the
reports page — that rename is Task 7's job, layered on top of a codebase
that already compiles and passes.

- [ ] **Step 1: Write the failing integration test for the new table**

Create `tests/integration/lavadores-roster.test.ts`:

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
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `LR${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: registrador } = await supabase.auth.admin.createUser({
    email: `registrador-lr-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  registradorId = registrador!.user!.id;

  const { data: lavador } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador Test ${Date.now()}` })
    .select()
    .single();
  lavadorId = lavador!.id;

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
  if (registradorId) await supabase.auth.admin.deleteUser(registradorId);
});

describe("lavadores roster", () => {
  it("permite crear un lavador (nombre, sin cuenta de acceso)", async () => {
    const { data, error } = await supabase
      .from("lavadores")
      .select("nombre, activo")
      .eq("id", lavadorId)
      .single();
    expect(error).toBeNull();
    expect(data?.activo).toBe(true);
  });

  it("crear_chequeo vincula chequeo_lavadores.lavador_id a la tabla lavadores, no a auth.users", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorId],
      items: puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      })),
    });
    createdChequeoIds.push(chequeoId);

    const { data, error } = await supabase
      .from("chequeo_lavadores")
      .select("lavador_id")
      .eq("chequeo_id", chequeoId);

    expect(error).toBeNull();
    expect(data).toEqual([{ lavador_id: lavadorId }]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/lavadores-roster.test.ts`
Expected: FAIL — `relation "public.lavadores" does not exist`

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/0009_lavadores_roster.sql`:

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

-- chequeo_lavadores moves from referencing auth.users to referencing the
-- new lavadores roster. No production data exists yet to preserve.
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

-- crear_chequeo: identical body to 0005_security_hardening.sql's version,
-- except the chequeo_lavadores insert now targets lavador_id.
create or replace function crear_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_items jsonb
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

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Debe evaluar al menos un punto del checklist';
  end if;

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por)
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

    insert into chequeo_items (chequeo_id, punto_checklist_id, resultado, nota_pertenencias)
    values (
      v_chequeo_id,
      (v_item->>'punto_checklist_id')::uuid,
      (v_item->>'resultado')::resultado_checklist,
      v_item->>'nota_pertenencias'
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

grant execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb)
  to authenticated, service_role;
```

- [ ] **Step 4: Apply and run the new test**

Run: `npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/lavadores-roster.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Fix `rankingFallasPorLavador`'s column reference**

In `lib/domain/reportes.ts`, `rankingFallasPorLavador` currently does:

```ts
  const { data: lavadores, error: lavadoresError } = await supabase
    .from("chequeo_lavadores")
    .select("chequeo_id, usuario_id")
    .in("chequeo_id", chequeoIds);
  if (lavadoresError) throw new Error(lavadoresError.message);

  const chequeoIdPorItem = new Map((items ?? []).map((i) => [i.id, i.chequeo_id]));
  const lavadoresPorChequeo = new Map<string, string[]>();
  for (const l of lavadores ?? []) {
    const lista = lavadoresPorChequeo.get(l.chequeo_id) ?? [];
    lista.push(l.usuario_id);
    lavadoresPorChequeo.set(l.chequeo_id, lista);
  }
```

Change `.select("chequeo_id, usuario_id")` to
`.select("chequeo_id, lavador_id")`, and `lista.push(l.usuario_id)` to
`lista.push(l.lavador_id)`. Nothing else in this function changes — the
external return shape (`{usuarioId, totalFallas}`) is untouched in this
task; Task 7 renames it deliberately as its own step, not mixed in here.

- [ ] **Step 6: Add the `Lavador` domain type**

In `lib/domain/types.ts`, add:

```ts
export interface Lavador {
  id: string;
  nombre: string;
  activo: boolean;
}
```

- [ ] **Step 7: Fix `tests/integration/chequeos.test.ts`**

This file's `beforeAll` created one auth user (`usuarioId`) and reused it
for both `registradoPor` and the `lavadores` array. Those are now two
different kinds of id. Replace the file's full contents:

```ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearChequeo } from "@/lib/domain/chequeos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let lavadorId: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `AB${Date.now()}`, marca_modelo: "Toyota Hilux", tipo: "camioneta" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `lavador-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: lavador } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador CT ${Date.now()}` })
    .select()
    .single();
  lavadorId = lavador!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

afterAll(async () => {
  for (const chequeoId of createdChequeoIds) {
    const { data: items } = await supabase
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    const itemIds = (items ?? []).map((i) => i.id);
    if (itemIds.length > 0) {
      await supabase.from("fallas").delete().in("chequeo_item_id", itemIds);
    }
    await supabase.from("chequeos").delete().eq("id", chequeoId);
  }
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
  if (lavadorId) {
    await supabase.from("lavadores").delete().eq("id", lavadorId);
  }
  if (usuarioId) {
    await supabase.auth.admin.deleteUser(usuarioId);
  }
});

describe("crearChequeo", () => {
  it("creates a chequeo with its lavadores and 14 checklist items", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      items: puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      })),
    });

    expect(chequeoId).toBeTruthy();
    createdChequeoIds.push(chequeoId);

    const { data: items } = await supabase
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    expect(items).toHaveLength(14);

    const { data: lavadores } = await supabase
      .from("chequeo_lavadores")
      .select("lavador_id")
      .eq("chequeo_id", chequeoId);
    expect(lavadores).toEqual([{ lavador_id: lavadorId }]);
  });

  it("rejects a chequeo with zero lavadores before calling the database", async () => {
    await expect(
      crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: "Lavado completo",
        registradoPor: usuarioId,
        lavadores: [],
        items: puntoIds.map((puntoChecklistId) => ({
          puntoChecklistId,
          resultado: "excelente" as const,
        })),
      })
    ).rejects.toThrow(/al menos un lavador/i);
  });
});
```

- [ ] **Step 8: Fix `tests/integration/crear-chequeo-fallas.test.ts`**

Read the current file first (`Read tests/integration/crear-chequeo-fallas.test.ts`)
to confirm its exact structure before editing — it uses `testUserId` both
as `p_registrado_por` and inside `p_lavadores` in three separate RPC calls
(lines ~113-126, ~150-167, ~178-190 as of the last time this file was
touched; confirm against what you actually read, don't trust these line
numbers blindly). Add a lavador row in its `beforeAll` (alongside the
existing `adminClient.auth.admin.createUser` call), store its id in a new
module-scoped `let testLavadorId: string;`, and change every
`p_lavadores: [testUserId]` to `p_lavadores: [testLavadorId]` — leave
`p_registrado_por: testUserId` untouched in all three calls, that part is
still correct. Add `if (testLavadorId) await adminClient.from("lavadores").delete().eq("id", testLavadorId);`
to the file's `afterAll`, ordered before the `deleteUser` call (matches
the existing convention of deleting dependents before the user).

- [ ] **Step 9: Fix `tests/integration/reportes.test.ts`**

Read the current file first (`Read tests/integration/reportes.test.ts`) to
confirm its exact current structure. It declares `lavadorA`/`lavadorB` (in
the outer `beforeAll`) and `lavadorC`/`lavadorD` (in a nested `beforeAll`)
as auth-user ids, and reuses `lavadorA`/`lavadorC` for both
`registradoPor` and inside the `lavadores` array. Apply these changes:

1. In the outer `beforeAll`: after creating `userA`/`userB` as auth users
   (keep this — one of them still needs to be a real registrador), add a
   separate auth user for `registradoPor`, e.g.:
   ```ts
   const { data: registrador } = await supabase.auth.admin.createUser({
     email: `registrador-rpt-${Date.now()}@lavado.test`,
     password: "clave-segura-123",
     email_confirm: true,
   });
   const registradorId = registrador!.user!.id;
   ```
   Declare `let registradorId: string;` at module scope (near the other
   `let` declarations) instead of `const` inside `beforeAll`, so it's
   reachable from `afterAll`.
2. Change what `lavadorA`/`lavadorB` are created as: instead of
   `supabase.auth.admin.createUser(...)`, insert into `lavadores`:
   ```ts
   const { data: lavA } = await supabase
     .from("lavadores")
     .insert({ nombre: `Lavador A ${Date.now()}` })
     .select()
     .single();
   lavadorA = lavA!.id;
   ```
   (same shape for `lavadorB`). Do the same for `lavadorC`/`lavadorD` in
   the nested `describe`'s `beforeAll`, and add a second `registradorId2`
   (or reuse `registradorId` from the outer scope — reusing is fine here,
   `registrado_por` has no uniqueness constraint, it's just an FK).
3. In both `crearChequeo(...)` calls, change `registradoPor: lavadorA` →
   `registradoPor: registradorId`, and `registradoPor: lavadorC` →
   `registradoPor: registradorId` (reusing the same one is fine).
   `lavadores: [lavadorA, lavadorB]` / `lavadores: [lavadorC, lavadorD]`
   stay as-is — those variables now hold `lavadores.id` values, which is
   exactly what the array needs.
4. Update `afterAll`: replace
   `if (lavadorA) await supabase.auth.admin.deleteUser(lavadorA);` (and
   the equivalent for B, C, D) with
   `if (lavadorA) await supabase.from("lavadores").delete().eq("id", lavadorA);`
   for all four. Add `if (registradorId) await supabase.auth.admin.deleteUser(registradorId);`
   once, after the four lavador deletes (deleting the roster rows first
   doesn't matter for FK order since `lavadores` isn't referenced by
   `chequeos`/`registrado_por`, but delete it after the chequeos that
   reference it via `chequeo_lavadores` are already gone via the cascade
   from `chequeos` deletion earlier in the same `afterAll` — keep the
   existing delete order: chequeo_items/fallas → chequeos → vehiculos →
   [lavadores rows] → [the one auth user]).
5. The ranking assertions themselves (`ranking.find((r) => r.usuarioId === lavadorA)`,
   `.totalFallas`) do **not** need to change in this task — the field name
   `usuarioId` and the comparison values (`lavadorA` etc., now holding
   `lavadores.id`s) still line up correctly, since Step 5 above only
   changed which column the query reads, not the shape of what
   `rankingFallasPorLavador` returns.

- [ ] **Step 10: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing — `chequeos.test.ts`, `crear-chequeo-fallas.test.ts`,
`reportes.test.ts`, and the new `lavadores-roster.test.ts` all green.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 11: Commit**

```bash
git add supabase/migrations/0009_lavadores_roster.sql lib/domain/types.ts lib/domain/reportes.ts tests/integration/chequeos.test.ts tests/integration/crear-chequeo-fallas.test.ts tests/integration/reportes.test.ts tests/integration/lavadores-roster.test.ts
git commit -m "feat: move lavadores from login accounts to a simple roster"
```

---

## Task 5: Catálogo de Lavadores

**Files:**
- Create: `app/catalogos/lavadores/page.tsx`

**Interfaces:**
- Consumes: `Lavador` (Task 4), `CatalogoManager` (unchanged).
- Produces: the `/catalogos/lavadores` route — leaf page, no further
  consumers within this plan.

- [ ] **Step 1: Implement the page**

Create `app/catalogos/lavadores/page.tsx`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Lavador } from "@/lib/domain/types";

export default function LavadoresPage() {
  return (
    <CatalogoManager<Lavador>
      tabla="lavadores"
      titulo="Lavadores"
      ordenarPor="nombre"
      campos={[{ nombre: "nombre", etiqueta: "Nombre" }]}
      renderFila={(l) => l.nombre}
    />
  );
}
```

- [ ] **Step 2: Run the full suite and build**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npm run build`
Expected: succeeds, `/catalogos/lavadores` listed in the route table.

- [ ] **Step 3: Commit**

```bash
git add app/catalogos/lavadores/page.tsx
git commit -m "feat: add lavadores catalog page"
```

---

## Task 6: LavadoresPicker — Roster con Alta Rápida

**Files:**
- Modify: `components/LavadoresPicker.tsx`
- Test: `tests/unit/lavadores-picker.test.tsx`

**Interfaces:**
- Consumes: `Lavador` (Task 4), `listarActivos`/`crearItem`
  (unchanged).
- Produces: `LavadoresPicker` keeps its existing external contract
  (`value: string[]`, `onChange: (lavadorIds: string[]) => void`) — the
  ids it now emits are `lavadores.id` values instead of `auth.users.id`
  values, which is exactly what `app/chequeos/new/page.tsx` already
  expects to pass through to `crearChequeo`'s `lavadores` field
  unchanged (no caller-side change needed).

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lavadores-picker.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarActivos = vi.fn().mockResolvedValue([
  { id: "lav-1", nombre: "Juan Pérez", activo: true },
  { id: "lav-2", nombre: "María López", activo: true },
]);
const crearItem = vi.fn().mockResolvedValue({ id: "lav-3", nombre: "Pedro Gómez", activo: true });
vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: (...args: unknown[]) => listarActivos(...args),
  crearItem: (...args: unknown[]) => crearItem(...args),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import { LavadoresPicker } from "@/components/LavadoresPicker";

describe("LavadoresPicker", () => {
  it("carga los lavadores activos y permite seleccionar por checkbox", async () => {
    const onChange = vi.fn();
    render(<LavadoresPicker value={[]} onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Juan Pérez")).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText("Juan Pérez"));
    expect(onChange).toHaveBeenCalledWith(["lav-1"]);
  });

  it("permite agregar un lavador nuevo sin salir de la pantalla", async () => {
    const onChange = vi.fn();
    render(<LavadoresPicker value={[]} onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Juan Pérez")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.change(screen.getByLabelText(/nuevo lavador/i), {
      target: { value: "Pedro Gómez" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() =>
      expect(crearItem).toHaveBeenCalledWith(expect.anything(), "lavadores", {
        nombre: "Pedro Gómez",
        activo: true,
      })
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/lavadores-picker.test.tsx`
Expected: FAIL — the current component reads `email` from
`usuarios_publicos`, not `nombre` from `lavadores`; `screen.getByText("Juan Pérez")`
never appears.

- [ ] **Step 3: Rewrite the component**

Replace the full contents of `components/LavadoresPicker.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem } from "@/lib/domain/catalogos";
import type { Lavador } from "@/lib/domain/types";

interface LavadoresPickerProps {
  value: string[];
  onChange: (lavadorIds: string[]) => void;
}

export function LavadoresPicker({ value, onChange }: LavadoresPickerProps) {
  const [lavadores, setLavadores] = useState<Lavador[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");

  async function cargar() {
    const supabase = createBrowserSupabaseClient();
    try {
      const data = await listarActivos<Lavador>(supabase.from.bind(supabase), "lavadores", "nombre");
      setLavadores(data);
    } catch {
      setError("No se pudieron cargar los lavadores, recarga la página");
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  async function handleGuardarNuevo(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoNombre.trim()) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await crearItem(supabase.from.bind(supabase), "lavadores", {
        nombre: nuevoNombre.trim(),
        activo: true,
      });
      await cargar();
      setNuevoNombre("");
      setAgregando(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <fieldset>
      <legend>Lavadores</legend>
      {error && <p className="text-red-600">{error}</p>}
      {!error && lavadores.length === 0 && (
        <p className="text-sm text-gray-600">No hay lavadores registrados.</p>
      )}
      {lavadores.map((l) => (
        <label key={l.id} className="mr-4 block">
          <input type="checkbox" checked={value.includes(l.id)} onChange={() => toggle(l.id)} />
          {` ${l.nombre}`}
        </label>
      ))}
      <button
        type="button"
        onClick={() => setAgregando(!agregando)}
        className="mt-1 rounded border px-3 py-1"
        title="Agregar lavador"
      >
        +
      </button>
      {agregando && (
        <form onSubmit={handleGuardarNuevo} className="mt-2 flex items-end gap-2">
          <div>
            <label htmlFor="nuevoLavador">Nuevo lavador</label>
            <input
              id="nuevoLavador"
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="mt-1 rounded border p-2"
            />
          </div>
          <button type="submit" className="rounded bg-blue-600 px-3 py-2 text-white">
            Guardar
          </button>
        </form>
      )}
    </fieldset>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/lavadores-picker.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing — `app/chequeos/new/page.tsx` uses `LavadoresPicker`
unchanged (same props), so this is a drop-in replacement.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add components/LavadoresPicker.tsx tests/unit/lavadores-picker.test.tsx
git commit -m "feat: LavadoresPicker reads the lavadores roster, with quick-add"
```

---

## Task 7: Ranking de Lavadores — Renombrar a la Semántica del Roster

**Files:**
- Modify: `lib/domain/reportes.ts` (`RankingLavador` shape + `rankingFallasPorLavador`)
- Modify: `components/RankingLavadores.tsx`
- Modify: `app/reportes/page.tsx`
- Modify: `tests/integration/reportes.test.ts`

**Interfaces:**
- Consumes: `lavadores.nombre` (Task 4's schema), replacing the
  `usuarios_publicos`/email lookup this page used before.
- Produces: `RankingLavador { lavadorId: string; totalFallas: number }`
  (renamed from `{usuarioId, totalFallas}`) — no task after this one
  consumes it, this is the last piece of the lavador-identity rename.

- [ ] **Step 1: Rename the return shape in `rankingFallasPorLavador`**

In `lib/domain/reportes.ts`, change:

```ts
export interface RankingLavador {
  usuarioId: string;
  totalFallas: number;
}
```

to:

```ts
export interface RankingLavador {
  lavadorId: string;
  totalFallas: number;
}
```

And in the function body, change the final map:

```ts
  return Array.from(conteo.entries())
    .map(([usuarioId, totalFallas]) => ({ usuarioId, totalFallas }))
    .sort((a, b) => b.totalFallas - a.totalFallas);
```

to:

```ts
  return Array.from(conteo.entries())
    .map(([lavadorId, totalFallas]) => ({ lavadorId, totalFallas }))
    .sort((a, b) => b.totalFallas - a.totalFallas);
```

(The `conteo` map's keys were always `lavador_id` values after Task 4;
only the exported field name changes here.)

- [ ] **Step 2: Update `tests/integration/reportes.test.ts`'s ranking assertions**

Change `ranking.find((r) => r.usuarioId === lavadorA)` (and the three
other occurrences: `lavadorB`, `lavadorC`, `lavadorD`) to
`ranking.find((r) => r.lavadorId === lavadorA)` etc. — a pure rename,
values and logic are unchanged.

- [ ] **Step 3: Run the affected test to verify it still passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: PASS (all tests in this file).

- [ ] **Step 4: Generalize `RankingLavadores`**

Replace the full contents of `components/RankingLavadores.tsx`:

```tsx
interface RankingLavadoresProps {
  ranking: { id: string; nombre: string; total: number }[];
  columnaTotal?: string;
}

export function RankingLavadores({ ranking, columnaTotal = "Fallas" }: RankingLavadoresProps) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr>
          <th>Lavador</th>
          <th>{columnaTotal}</th>
        </tr>
      </thead>
      <tbody>
        {ranking.map((r) => (
          <tr key={r.id}>
            <td>{r.nombre}</td>
            <td>{r.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

This generalizes the component (any `{id, nombre, total}` list, with an
optional column label) so Task 12's "mejor lavador" section can reuse it
directly instead of duplicating a near-identical table.

- [ ] **Step 5: Update `tests/unit/ranking-lavadores.test.tsx`**

Read the current file first (`Read tests/unit/ranking-lavadores.test.tsx`).
It renders `<RankingLavadores ranking={[{usuarioId, email, totalFallas}, ...]} />`
and asserts on rendered rows. Update its fixture data to the new shape
(`{id, nombre, total}` instead of `{usuarioId, email, totalFallas}`) and
its assertions accordingly — the test's intent (renders each lavador's
name and count in descending order) doesn't change, only the field names
in the fixture and any `r.email`/`r.usuarioId` references in the
assertions, which become `r.nombre`/`r.id`.

Run: `npm test -- tests/unit/ranking-lavadores.test.tsx`
Expected: PASS after the update.

- [ ] **Step 6: Update the reports page**

In `app/reportes/page.tsx`:

Remove the `usuarios_publicos` query and `emailPorId` map entirely (Task 8
removes the view itself; this page must stop reading it first). Replace
the `try` block's tail — from `const { data, error } = await supabase.from("usuarios_publicos")...`
through `usuarios = (data ?? [])...` — with nothing (delete those lines).
Remove the `let usuarios: { id: string; email: string }[];` declaration.

Replace the block:

```ts
  const emailPorId = new Map(
    usuarios.map((u: { id: string; email: string }) => [u.id, u.email])
  );
  const rankingConEmail = ranking.map((r) => ({
    ...r,
    email: emailPorId.get(r.usuarioId) ?? r.usuarioId,
  }));
```

with a query for lavador names and a mapped ranking, since
`rankingFallasPorLavador` returns ids, not names. This new query must go
INSIDE the existing `try` block (right after the `Promise.all` call,
before its closing brace) — not after it — with the same explicit error
check every other query in that block uses, so a failure here degrades
to the same error page instead of silently falling back to raw ids or
risking an unhandled throw:

```ts
    const { data: lavadoresData, error: lavadoresError } = await supabase
      .from("lavadores")
      .select("id, nombre");
    if (lavadoresError) throw new Error(lavadoresError.message);
```

Declare `let lavadoresData: { id: string; nombre: string }[];` alongside
the other `let` declarations above the `try` block. After the `try/catch`
block (same place as before), build the map and the mapped ranking:

```ts
  const nombrePorLavadorId = new Map((lavadoresData ?? []).map((l) => [l.id, l.nombre as string]));
  const rankingConNombre = ranking.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.totalFallas,
  }));
```

And change the JSX using it:

```tsx
      <section>
        <h2 className="mb-2 text-lg font-medium">Ranking de fallas por lavador</h2>
        <RankingLavadores ranking={rankingConNombre} />
      </section>
```

(drops `email={...}` prop shape, `RankingLavadores` now takes
`ranking`/optional `columnaTotal` per Step 4).

- [ ] **Step 7: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 8: Commit**

```bash
git add lib/domain/reportes.ts components/RankingLavadores.tsx app/reportes/page.tsx tests/integration/reportes.test.ts tests/unit/ranking-lavadores.test.tsx
git commit -m "feat: rename lavador ranking fields from usuario/email to lavador/nombre"
```

---

## Task 8: Eliminar la Vista `usuarios_publicos`

**Files:**
- Create: `supabase/migrations/0010_drop_usuarios_publicos.sql`

**Interfaces:**
- Consumes: nothing — this task exists specifically because, after Tasks
  6 and 7, nothing in the codebase reads `usuarios_publicos` anymore.
- Produces: nothing further consumes this; it's a removal.

- [ ] **Step 1: Confirm nothing still references the view**

Run: `grep -rn "usuarios_publicos" --include="*.ts" --include="*.tsx" .`
(from the repo root)
Expected: no matches in `lib/`, `app/`, or `components/` (the only
remaining reference, if any, should be historical mentions inside
`.superpowers/sdd/**` ledger files or old migration files under
`supabase/migrations/`, which this task does not touch or need to
remove — migrations are an immutable history, not live code). If this
grep finds a live `.ts`/`.tsx` reference outside those excluded
locations, STOP and report BLOCKED — Tasks 6/7 didn't fully migrate away
from the view and this task cannot proceed safely.

- [ ] **Step 2: Write the migration**

Create `supabase/migrations/0010_drop_usuarios_publicos.sql`:

```sql
-- No longer used: LavadoresPicker and the ranking report both moved to
-- the `lavadores` roster (see 0009_lavadores_roster.sql and the
-- lib/domain/reportes.ts rename that followed it). Dropping this view
-- also closes the `auth_users_exposed` advisory finding that was
-- deliberately parked (not fixed) in 0005_security_hardening.sql — see
-- that migration's long comment for the full history. There is nothing
-- left to replace it with; it's simply gone.
drop view if exists usuarios_publicos;
```

- [ ] **Step 3: Apply and verify**

Run: `npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing (nothing queries this view anymore, confirmed in
Step 1).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0010_drop_usuarios_publicos.sql
git commit -m "feat: drop the now-unused usuarios_publicos view"
```

---

## Task 9: Perfiles y Usuario Master

**Files:**
- Create: `supabase/migrations/0011_perfiles_master.sql`
- Create: `docs/superpowers/marcar-master.md`

**Interfaces:**
- Consumes: nothing new.
- Produces: the `perfiles` table (with `es_master`) and the
  `on_auth_user_created` trigger — consumed by Task 10 (the creation
  Route Handler checks `es_master`) and Task 11 (the home page checks it
  too).

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/perfiles.test.ts`:

```ts
import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let userId: string;

afterAll(async () => {
  if (userId) {
    await supabase.auth.admin.deleteUser(userId);
  }
});

describe("perfiles", () => {
  it("un usuario nuevo obtiene automáticamente un perfil con es_master en false", async () => {
    const { data: user, error: userError } = await supabase.auth.admin.createUser({
      email: `perfil-test-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    expect(userError).toBeNull();
    userId = user!.user!.id;

    const { data: perfil, error: perfilError } = await supabase
      .from("perfiles")
      .select("es_master")
      .eq("id", userId)
      .single();

    expect(perfilError).toBeNull();
    expect(perfil?.es_master).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/perfiles.test.ts`
Expected: FAIL — `relation "public.perfiles" does not exist`

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/0011_perfiles_master.sql`:

```sql
create table perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  es_master boolean not null default false,
  created_at timestamptz not null default now()
);

alter table perfiles enable row level security;

-- Read-only via the API: every authenticated user can check whether
-- *anyone* is master (needed so the UI can decide whether to show the
-- "crear usuario" link for the current session), but nobody can write
-- through RLS — only the trigger below (running as postgres) and manual
-- database edits touch this table.
create policy "authenticated_read_perfiles" on perfiles
  for select using (auth.role() = 'authenticated');
grant select on perfiles to authenticated, service_role;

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

- [ ] **Step 4: Apply and run the test**

Run: `npx supabase db reset`
Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/perfiles.test.ts`
Expected: PASS

- [ ] **Step 5: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing — every existing test that creates a user via
`supabase.auth.admin.createUser` now also implicitly creates a `perfiles`
row via the trigger; none of them assert anything about `perfiles`, so
this is purely additive and shouldn't break anything. If any test's
`afterAll` deletes the user and something else unexpectedly still
references their `perfiles` row, the `on delete cascade` on
`perfiles.id` handles it automatically — confirm this by re-running the
full suite twice in a row.

- [ ] **Step 6: Write the operator note for marking the master account**

Create `docs/superpowers/marcar-master.md`:

```markdown
# Marcar la cuenta master

Después de aplicar la migración `0011_perfiles_master.sql`, hay que
marcar manualmente cuál cuenta es la master — no hay una forma
declarativa de saberlo de antemano, y por diseño nadie puede
auto-promoverse a master vía la API (la tabla `perfiles` no tiene policy
de `update` para `authenticated`).

Con la Service Role Key (nunca la anon key), ejecutar contra la base
real:

\`\`\`sql
update perfiles
set es_master = true
where id = (select id from auth.users where email = 'admin@lavado.local');
\`\`\`

Ajustar el email según corresponda al entorno (local, producción). Solo
debería haber una cuenta marcada como master a la vez — esta versión de
la app no construye un flujo para transferir o revocar el estado de
master desde la UI.
```

- [ ] **Step 7: Mark the local dev account as master**

Run this against the local stack (using the values from
`.env.test.local`'s `SUPABASE_TEST_URL`/`SUPABASE_TEST_SERVICE_ROLE_KEY`):

```bash
node -e "
require('dotenv').config({path: '.env.test.local'});
const { createClient } = require('@supabase/supabase-js');
const admin = createClient(process.env.SUPABASE_TEST_URL, process.env.SUPABASE_TEST_SERVICE_ROLE_KEY);
(async () => {
  const { data: users } = await admin.auth.admin.listUsers();
  const masterUser = users.users.find((u) => u.email === 'admin@lavado.local');
  if (!masterUser) { console.log('admin@lavado.local not found locally — skip, this is expected if the local DB was freshly reset and no one has logged in yet this session; the coordinator will recreate this account and can re-run this step.'); process.exit(0); }
  const { error } = await admin.from('perfiles').update({ es_master: true }).eq('id', masterUser.id);
  if (error) { console.error(error.message); process.exit(1); }
  console.log('Marked', masterUser.email, 'as master');
})();
"
```

This is a one-off operational step, not something later tasks depend on
programmatically — if `admin@lavado.local` doesn't exist yet in this
session's fresh local database, that's fine, note it in your report
rather than treating it as a failure.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0011_perfiles_master.sql docs/superpowers/marcar-master.md tests/integration/perfiles.test.ts
git commit -m "feat: add perfiles table with an es_master flag and auto-provisioning trigger"
```

---

## Task 10: Creación de Usuarios — Route Handler Segura

**Files:**
- Create: `app/api/usuarios/route.ts`
- Test: `tests/integration/api-usuarios.test.ts`

**Interfaces:**
- Consumes: `perfiles.es_master` (Task 9).
- Produces: `POST /api/usuarios` — consumed by Task 11's UI form.

- [ ] **Step 1: Confirm the service role key is available locally**

Run: `grep SUPABASE_TEST_SERVICE_ROLE_KEY .env.test.local` — note the
value (without printing it in your report; just confirm it's present).
Add the same value to `.env.local` under the name
`SUPABASE_SERVICE_ROLE_KEY` (NOT `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`
— this must never be exposed to the browser). `.env.local` is already
gitignored (confirmed by every prior task in this project using it) — if
`SUPABASE_SERVICE_ROLE_KEY` is already present in `.env.local` from a
previous session, leave it as-is.

- [ ] **Step 2: Write the failing integration test**

Create `tests/integration/api-usuarios.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let masterId: string;
let masterAccessToken: string;
let noMasterId: string;
let noMasterAccessToken: string;
let createdUserId: string | null = null;

beforeAll(async () => {
  const masterEmail = `master-api-${Date.now()}@lavado.test`;
  const { data: master } = await supabase.auth.admin.createUser({
    email: masterEmail,
    password: "clave-segura-123",
    email_confirm: true,
  });
  masterId = master!.user!.id;
  await supabase.from("perfiles").update({ es_master: true }).eq("id", masterId);
  const { data: masterSession } = await supabase.auth.signInWithPassword({
    email: masterEmail,
    password: "clave-segura-123",
  });
  masterAccessToken = masterSession!.session!.access_token;

  const noMasterEmail = `no-master-api-${Date.now()}@lavado.test`;
  const { data: noMaster } = await supabase.auth.admin.createUser({
    email: noMasterEmail,
    password: "clave-segura-123",
    email_confirm: true,
  });
  noMasterId = noMaster!.user!.id;
  const { data: noMasterSession } = await supabase.auth.signInWithPassword({
    email: noMasterEmail,
    password: "clave-segura-123",
  });
  noMasterAccessToken = noMasterSession!.session!.access_token;
});

afterAll(async () => {
  if (createdUserId) await supabase.auth.admin.deleteUser(createdUserId);
  if (masterId) await supabase.auth.admin.deleteUser(masterId);
  if (noMasterId) await supabase.auth.admin.deleteUser(noMasterId);
});

const APP_URL = "http://127.0.0.1:3000";

describe("POST /api/usuarios", () => {
  it("un usuario que no es master recibe 403 y no crea nada", async () => {
    const email = `rechazado-${Date.now()}@lavado.test`;
    const res = await fetch(`${APP_URL}/api/usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${noMasterAccessToken}`,
      },
      body: JSON.stringify({ email, password: "clave-segura-123" }),
    });
    expect(res.status).toBe(403);

    const { data } = await supabase
      .from("perfiles")
      .select("id")
      .eq("id", (await supabase.auth.admin.listUsers()).data.users.find((u) => u.email === email)?.id ?? "no-existe");
    expect(data).toEqual([]);
  });

  it("el master puede crear una cuenta nueva", async () => {
    const email = `nuevo-cajera-${Date.now()}@lavado.test`;
    const res = await fetch(`${APP_URL}/api/usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${masterAccessToken}`,
      },
      body: JSON.stringify({ email, password: "clave-segura-123" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.email).toBe(email);
    createdUserId = body.id;

    const { data: users } = await supabase.auth.admin.listUsers();
    expect(users.users.some((u) => u.email === email)).toBe(true);
  });
});
```

Note: this test needs the Next.js dev server running at
`http://127.0.0.1:3000` (a Route Handler can't be exercised via a plain
Supabase client the way domain functions can — it's an actual HTTP
endpoint). Before running it, start the dev server in the background:
`npm run dev &` (or use whatever backgrounding mechanism your shell
provides), wait for `✓ Ready`, run the test, then stop the server.
Document this in your report — do not assume it silently in a CI-like
context.

Note on auth strategy: the Route Handler in Step 4 below authenticates
via the `Authorization: Bearer <access_token>` header, NOT via
`@supabase/ssr` cookie-based session reading. This is deliberate, not an
oversight: `createBrowserSupabaseClient()` (`lib/supabase/client.ts`,
used by the whole app already) writes the session into
`@supabase/ssr`-managed cookies with a versioned, chunked, base64-encoded
format — real in a browser, but there is no browser here, and fabricating
that exact cookie format in a Node test would be fragile and tied to the
SDK's internal serialization. A bearer token sent explicitly in the
`Authorization` header needs no cookie-format knowledge at all and is
just as secure (still a real, server-side-verified JWT) — the tradeoff is
that Task 11's client-side fetch call must explicitly attach this header
(see Task 11 Step 3's note), rather than relying on the browser's
automatic same-origin cookie behavior.

- [ ] **Step 3: Run test to verify it fails**

With the dev server running, run:
`npx dotenv -e .env.test.local -- npm test -- tests/integration/api-usuarios.test.ts`
Expected: FAIL — every `fetch` call gets a connection error or 404 (the
route doesn't exist yet).

- [ ] **Step 4: Implement the Route Handler**

Create `app/api/usuarios/route.ts`:

```ts
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const { email, password } = await request.json();

  if (!email || !password) {
    return NextResponse.json({ error: "Correo y contraseña son obligatorios" }, { status: 400 });
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;

  if (!token) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const userClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    }
  );

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser(token);

  if (userError || !user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  // Read as the caller (RLS-scoped via their own token), not as the
  // service role: perfiles has no write policy for authenticated, so
  // this read carries no elevated privilege — least-privilege access,
  // the service-role key stays reserved for the account-creation call
  // below, which is the one operation that genuinely needs it.
  const { data: perfil, error: perfilError } = await userClient
    .from("perfiles")
    .select("es_master")
    .eq("id", user.id)
    .single();

  if (perfilError || !perfil?.es_master) {
    return NextResponse.json({ error: "Solo el usuario master puede crear cuentas nuevas" }, { status: 403 });
  }

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (createError) {
    return NextResponse.json({ error: createError.message }, { status: 400 });
  }

  return NextResponse.json({ id: created.user.id, email: created.user.email });
}
```

- [ ] **Step 5: Run test to verify it passes**

With the dev server running (restart it if you started it before this
route existed — Next.js dev mode usually picks up new route files
without a restart, but confirm), run:
`npx dotenv -e .env.test.local -- npm test -- tests/integration/api-usuarios.test.ts`
Expected: PASS (2 tests). Stop the dev server afterward if you started it
solely for this test run.

- [ ] **Step 6: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing (this new test file needs the dev server as noted;
if your test runner invocation doesn't have it running, this one file
will fail with connection errors while everything else passes — that's
expected in that specific scenario, but for your own verification, run it
with the server up per Step 5).

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add app/api/usuarios/route.ts tests/integration/api-usuarios.test.ts
git commit -m "feat: add POST /api/usuarios, gated on perfiles.es_master"
```

---

## Task 11: Pantalla "Crear Usuario" y Enlace Condicional

**Files:**
- Create: `app/usuarios/nuevo/page.tsx`
- Modify: `app/page.tsx`
- Test: `tests/unit/crear-usuario-page.test.tsx`

**Interfaces:**
- Consumes: `POST /api/usuarios` (Task 10).
- Produces: the `/usuarios/nuevo` route — leaf page, no further
  consumers.

- [ ] **Step 1: Write the failing test for the form**

Create `tests/unit/crear-usuario-page.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const fetchMock = vi.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const getSession = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    auth: { getSession: (...args: unknown[]) => getSession(...args) },
  }),
}));

import CrearUsuarioPage from "@/app/usuarios/nuevo/page";

describe("CrearUsuarioPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
  });

  it("envía correo, contraseña y el token de la sesión actual a /api/usuarios, y muestra éxito", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ id: "u-1", email: "nueva@lavado.local" }),
    });

    render(<CrearUsuarioPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), {
      target: { value: "nueva@lavado.local" },
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: "clave-segura-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear cuenta/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/usuarios",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
          body: JSON.stringify({ email: "nueva@lavado.local", password: "clave-segura-123" }),
        })
      )
    );
    await waitFor(() =>
      expect(screen.getByText(/cuenta creada para nueva@lavado.local/i)).toBeInTheDocument()
    );
  });

  it("muestra el mensaje de error si la API rechaza la solicitud", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Solo el usuario master puede crear cuentas nuevas" }),
    });

    render(<CrearUsuarioPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), { target: { value: "x@lavado.local" } });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: "clave-segura-123" } });
    fireEvent.click(screen.getByRole("button", { name: /crear cuenta/i }));

    await waitFor(() =>
      expect(screen.getByText(/solo el usuario master puede crear cuentas nuevas/i)).toBeInTheDocument()
    );
  });

  it("muestra un error y no llama a fetch si no hay sesión activa", async () => {
    getSession.mockResolvedValue({ data: { session: null } });

    render(<CrearUsuarioPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), { target: { value: "x@lavado.local" } });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: "clave-segura-123" } });
    fireEvent.click(screen.getByRole("button", { name: /crear cuenta/i }));

    await waitFor(() =>
      expect(screen.getByText(/tu sesión expiró/i)).toBeInTheDocument()
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/crear-usuario-page.test.tsx`
Expected: FAIL — `Cannot find module '@/app/usuarios/nuevo/page'`

- [ ] **Step 3: Implement the page**

Create `app/usuarios/nuevo/page.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export default function CrearUsuarioPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setExito(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setError("Tu sesión expiró, vuelve a iniciar sesión e intenta de nuevo");
        return;
      }
      const res = await fetch("/api/usuarios", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "No se pudo crear la cuenta");
        return;
      }
      setExito(`Cuenta creada para ${body.email}`);
      setEmail("");
      setPassword("");
    } catch {
      setError("No se pudo crear la cuenta, intenta de nuevo");
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto mt-12 max-w-sm space-y-4 p-4">
      <h1 className="text-xl font-semibold">Crear usuario</h1>
      <form onSubmit={submitOnce} className="space-y-4">
        <div>
          <label htmlFor="email">Correo</label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        {error && <p className="text-red-600">{error}</p>}
        {exito && <p className="text-green-700">{exito}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-blue-600 p-2 text-white disabled:opacity-50"
        >
          Crear cuenta
        </button>
      </form>
    </main>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/crear-usuario-page.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Add the conditional link on the home page**

`app/page.tsx` is a Server Component today. Replace its full contents:

```tsx
import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
  { href: "/reportes", titulo: "Reportes" },
  { href: "/mantenimientos", titulo: "Historial de mantenimientos" },
  { href: "/mantenimientos/new", titulo: "Registrar mantenimiento" },
];

const CATALOGOS = [
  { href: "/catalogos/vehiculos", titulo: "Vehículos" },
  { href: "/catalogos/productos", titulo: "Productos" },
  { href: "/catalogos/equipos", titulo: "Equipos" },
  { href: "/catalogos/checklist", titulo: "Puntos del checklist" },
  { href: "/catalogos/tipos-servicio", titulo: "Tipos de servicio" },
  { href: "/catalogos/lavadores", titulo: "Lavadores" },
];

export default async function Home() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let esMaster = false;
  if (user) {
    const { data: perfil } = await supabase
      .from("perfiles")
      .select("es_master")
      .eq("id", user.id)
      .single();
    esMaster = perfil?.es_master ?? false;
  }

  return (
    <main className="mx-auto max-w-2xl space-y-8 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Control de Lavado</h1>
        <LogoutButton />
      </div>

      <section>
        <h2 className="mb-2 text-lg font-medium">Operación</h2>
        <ul className="divide-y">
          {OPERACION.map((item) => (
            <li key={item.href} className="py-2">
              <Link href={item.href} className="text-blue-600 underline">
                {item.titulo}
              </Link>
            </li>
          ))}
          {esMaster && (
            <li className="py-2">
              <Link href="/usuarios/nuevo" className="text-blue-600 underline">
                Crear usuario
              </Link>
            </li>
          )}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Catálogos</h2>
        <ul className="divide-y">
          {CATALOGOS.map((item) => (
            <li key={item.href} className="py-2">
              <Link href={item.href} className="text-blue-600 underline">
                {item.titulo}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
```

(This also adds the `/catalogos/tipos-servicio` and `/catalogos/lavadores`
links from Tasks 2/5, which the earlier tasks didn't wire into the menu —
doing it here, once, alongside the master-gated link, avoids touching this
shared file three separate times across this plan.)

- [ ] **Step 6: Run the full suite and build**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npm run build`
Expected: succeeds, `/usuarios/nuevo` listed in the route table.

- [ ] **Step 7: Commit**

```bash
git add app/usuarios/nuevo/page.tsx app/page.tsx tests/unit/crear-usuario-page.test.tsx
git commit -m "feat: add crear-usuario page, linked from home only for the master"
```

---

## Task 12: Reporte "Mejor Lavador"

**Files:**
- Modify: `lib/domain/reportes.ts`
- Modify: `app/reportes/page.tsx`
- Test: `tests/integration/reportes.test.ts`

**Interfaces:**
- Consumes: `chequeo_items`, `chequeo_lavadores` (unchanged schema from
  Task 4), `RankingLavadores` (Task 7's generalized version).
- Produces: `rankingExcelenciaPorLavador(supabase, desde, hasta): Promise<RankingLavador[]>`
  — no further consumers within this plan.

- [ ] **Step 1: Write the failing integration test**

Append to `tests/integration/reportes.test.ts` (new `describe` block —
don't touch the existing ones; this file already imports `crearChequeo`,
`supabase`, and has `vehiculoId`/`puntoIds` at module scope from the
existing `beforeAll`, all reusable here):

```ts
import { rankingExcelenciaPorLavador } from "@/lib/domain/reportes";

describe("rankingExcelenciaPorLavador", () => {
  let lavadorE: string;
  let lavadorF: string;
  let registradorId2: string;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const { data: lavE } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador E ${Date.now()}` })
      .select()
      .single();
    lavadorE = lavE!.id;

    const { data: lavF } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador F ${Date.now()}` })
      .select()
      .single();
    lavadorF = lavF!.id;

    const { data: registrador } = await supabase.auth.admin.createUser({
      email: `registrador-exc-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    registradorId2 = registrador!.user!.id;
  });

  afterAll(async () => {
    for (const id of createdIds) {
      const { data: items } = await supabase
        .from("chequeo_items")
        .select("id")
        .eq("chequeo_id", id);
      const itemIds = (items ?? []).map((i) => i.id);
      if (itemIds.length > 0) {
        await supabase.from("fallas").delete().in("chequeo_item_id", itemIds);
      }
      await supabase.from("chequeos").delete().eq("id", id);
    }
    if (lavadorE) await supabase.from("lavadores").delete().eq("id", lavadorE);
    if (lavadorF) await supabase.from("lavadores").delete().eq("id", lavadorF);
    if (registradorId2) await supabase.auth.admin.deleteUser(registradorId2);
  });

  it("cuenta un excelente por cada lavador del chequeo, sumando entre varios puntos", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId2,
      lavadores: [lavadorE, lavadorF],
      items: puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i < 3 ? ("excelente" as const) : ("corregir" as const),
        descripcionFalla: i < 3 ? undefined : `Falla en punto ${i + 1}`,
      })),
    });
    createdIds.push(chequeoId);

    const ranking = await rankingExcelenciaPorLavador(supabase, null, null);

    expect(ranking.find((r) => r.lavadorId === lavadorE)?.totalFallas).toBe(3);
    expect(ranking.find((r) => r.lavadorId === lavadorF)?.totalFallas).toBe(3);
  });
});
```

Note: the test reuses `RankingLavador`'s field name `totalFallas` for the
excellence count too, since `rankingExcelenciaPorLavador` returns the same
`RankingLavador[]` type as `rankingFallasPorLavador` (both are "a count
per lavador, sorted descending" — reusing the type avoids a near-duplicate
interface for what's structurally identical data).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: FAIL — `rankingExcelenciaPorLavador is not a function`

- [ ] **Step 3: Implement `rankingExcelenciaPorLavador`**

Append to `lib/domain/reportes.ts` (after `rankingFallasPorLavador`, don't
touch the existing functions):

```ts
export async function rankingExcelenciaPorLavador(
  supabase: SupabaseClient,
  desde: string | null,
  hasta: string | null
): Promise<RankingLavador[]> {
  let chequeosQuery = supabase.from("chequeos").select("id");
  if (desde) chequeosQuery = chequeosQuery.gte("fecha_hora", desde);
  if (hasta) chequeosQuery = chequeosQuery.lte("fecha_hora", hasta);

  const { data: chequeos, error: chequeosError } = await chequeosQuery;
  if (chequeosError) throw new Error(chequeosError.message);
  if (!chequeos || chequeos.length === 0) return [];

  const chequeoIds = chequeos.map((c) => c.id as string);
  const { data: items, error: itemsError } = await supabase
    .from("chequeo_items")
    .select("chequeo_id")
    .eq("resultado", "excelente")
    .in("chequeo_id", chequeoIds);
  if (itemsError) throw new Error(itemsError.message);
  if (!items || items.length === 0) return [];

  const { data: lavadores, error: lavadoresError } = await supabase
    .from("chequeo_lavadores")
    .select("chequeo_id, lavador_id")
    .in("chequeo_id", chequeoIds);
  if (lavadoresError) throw new Error(lavadoresError.message);

  const lavadoresPorChequeo = new Map<string, string[]>();
  for (const l of lavadores ?? []) {
    const lista = lavadoresPorChequeo.get(l.chequeo_id) ?? [];
    lista.push(l.lavador_id);
    lavadoresPorChequeo.set(l.chequeo_id, lista);
  }

  const conteo = new Map<string, number>();
  for (const item of items) {
    for (const lavadorId of lavadoresPorChequeo.get(item.chequeo_id as string) ?? []) {
      conteo.set(lavadorId, (conteo.get(lavadorId) ?? 0) + 1);
    }
  }

  return Array.from(conteo.entries())
    .map(([lavadorId, totalFallas]) => ({ lavadorId, totalFallas }))
    .sort((a, b) => b.totalFallas - a.totalFallas);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: PASS (all tests in the file, including the new one).

- [ ] **Step 5: Wire the new section into the reports page**

In `app/reportes/page.tsx`:

Add `rankingExcelenciaPorLavador` to the import from
`@/lib/domain/reportes`. Add it to the `Promise.all` array and its
destructuring (following the exact pattern already used for
`totalesProductosUsados` in this same file — read the current file to
match the surrounding `let`/destructure style precisely). After computing
`rankingConNombre` (from Task 7), add the equivalent for excellence:

```ts
  const rankingExcelenciaConNombre = rankingExcelencia.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.totalFallas,
  }));
```

(reuses the same `nombrePorLavadorId` map Task 7 already built — no new
query needed for names). Add a new section, placed directly after the
existing "Ranking de fallas por lavador" section:

```tsx
      <section>
        <h2 className="mb-2 text-lg font-medium">Mejor lavador (más Excelente)</h2>
        <RankingLavadores ranking={rankingExcelenciaConNombre} columnaTotal="Excelentes" />
      </section>
```

- [ ] **Step 6: Run the full suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all passing.

Run: `npx tsc --noEmit`
Expected: clean.

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 7: Commit**

```bash
git add lib/domain/reportes.ts app/reportes/page.tsx tests/integration/reportes.test.ts
git commit -m "feat: add mejor-lavador report (ranking by Excelente count)"
```

---

## Self-Review Notes

- **Spec coverage:** §3.1 (color) → Task 1. §3.2 (tipos_servicio) → Tasks
  2-3. §3.3 (lavadores roster + `usuarios_publicos` cleanup) → Tasks 4-8.
  §3.4/§4 (perfiles, master, secure user creation) → Tasks 9-10. §5.4
  (crear-usuario UI + conditional link) → Task 11. §5.5/§6 (mejor lavador
  report) → Task 12. §7 (error handling — 403 for non-master, duplicate
  email) is covered by Task 10's Route Handler and Task 11's error
  display. §8 (out of scope) has no corresponding task, as intended.
- **Placeholder scan:** no task contains "TBD", "similar to Task N", or an
  undemonstrated "add validation" step — every step shows the literal code
  to write. Task 4's Steps 8-9 describe edits to existing test files by
  instruction rather than full-file replacement (unlike Step 7's full
  replacement of `chequeos.test.ts`) because those two files are larger
  and the instructions are precise about exactly which lines change and
  to what — this is a deliberate choice, not a placeholder, and each
  instruction names the exact before/after values.
- **Type consistency:** `Lavador` (Task 4) is used identically in Tasks
  5-6. `RankingLavador` is renamed exactly once (Task 7,
  `usuarioId`→`lavadorId`) and every consumer (`reportes.test.ts`,
  `app/reportes/page.tsx`) is updated in that same task; Task 12 reuses
  the post-rename `RankingLavador` shape without reintroducing the old
  field name. `RankingLavadoresProps` (Task 7) is `{id, nombre, total}`
  and both Task 7's and Task 12's report-page call sites map their
  respective domain results into that exact shape.
