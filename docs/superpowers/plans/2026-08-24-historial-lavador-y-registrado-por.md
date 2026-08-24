# Historial por lavador + quién registró cada producto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let staff filter by a specific lavador to see how many vehicles they washed, what services, and their fallas in one place; and show which user registered each product usage against a chequeo.

**Architecture:** `perfiles` gains a readable `email` column (populated by the existing signup trigger, never by re-exposing `auth.users`). `uso_productos` gains a `registrado_por` column referencing `perfiles(id)` (not `auth.users(id)`, so PostgREST can embed the display name in one query). `registrar_uso_producto` gets a new 4-arg overload carrying that identity; the old 3-arg version is revoked from `authenticated`, mirroring how `iniciar_chequeo`/`completar_checklist_chequeo` superseded `crear_chequeo`. A new `historialLavador` domain function reuses the existing fallas→chequeo_items→chequeo_lavadores join pattern already established by `rankingFallasPorLavador`, scoped to one lavador.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (Postgres/Auth), Zod, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-24-historial-lavador-y-registrado-por-design.md`

## Global Constraints

- Migration file: `supabase/migrations/0020_registrado_por_uso_productos.sql` (confirmed next free number — `0019_entradas_productos.sql` is the latest applied).
- Every RPC uses `security definer` + `set search_path = public, pg_temp`.
- Grant new/changed functions to `authenticated, service_role` only, and explicitly `revoke execute ... from public` AND `revoke execute ... from anon` on any new signature — a plain grant is NOT sufficient to keep `anon` out on Supabase Cloud (this has bitten this repo twice already).
- `entradas_productos`/`registrar_entrada_producto` are NOT touched by this plan — they already have their own `registrado_por` pointed at `auth.users(id)` and are out of scope here.
- Every form in this codebase wraps its submit handler in `useSubmitOnce` and shows errors via `error.message` → `setError(...)` → `{error && <p className="text-red-600">{error}</p>}`.
- Every interior page starts with `<BackLink />`.
- Run tests with `npx dotenv -e .env.test.local -- npm test` (local Supabase must be running — `npx supabase status`; `npx supabase start` if not, Docker on PATH: `export PATH="/c/Users/Usuario/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH"`). Apply the new migration locally before running tests: `npx supabase db reset`.

---

### Task 1: Database migration — `perfiles.email`, `uso_productos.registrado_por`, new `registrar_uso_producto` overload

**Files:**
- Create: `supabase/migrations/0020_registrado_por_uso_productos.sql`
- Create: `tests/integration/registrado-por-uso-productos.test.ts`

**Interfaces:**
- Produces: `perfiles.email text` column; `uso_productos.registrado_por uuid references perfiles(id)`; SQL function `registrar_uso_producto(uuid, uuid, numeric, uuid) returns void`, granted to `authenticated, service_role`, revoked from `public`/`anon`. The old `registrar_uso_producto(uuid, uuid, numeric)` overload's `authenticated` grant is revoked (function stays defined — migrations are immutable history).

- [ ] **Step 1: Write the migration file**

```sql
-- supabase/migrations/0020_registrado_por_uso_productos.sql

-- Give perfiles a human-readable identity, populated by the existing
-- signup trigger — NOT by re-exposing auth.users (see
-- 0010_drop_usuarios_publicos.sql for why that's unsafe). perfiles is
-- already readable by any authenticated caller (0011_perfiles_master.sql),
-- so no new RLS/grant is needed for this column.
alter table perfiles add column email text;

update perfiles p
set email = u.email
from auth.users u
where p.id = u.id and p.email is null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.perfiles (id, es_master, email)
  values (new.id, false, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

-- Track who registered each product usage. References perfiles(id), not
-- auth.users(id) directly, so PostgREST can embed the display name in one
-- query — perfiles.id already has a guaranteed 1:1 relationship with
-- auth.users.id via the trigger above.
alter table uso_productos add column registrado_por uuid references perfiles(id);

create or replace function registrar_uso_producto(
  p_chequeo_id uuid,
  p_producto_id uuid,
  p_cantidad numeric,
  p_registrado_por uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a cero';
  end if;

  insert into uso_productos (chequeo_id, producto_id, cantidad, registrado_por)
  values (p_chequeo_id, p_producto_id, p_cantidad, p_registrado_por);

  update productos
  set stock_actual = stock_actual - p_cantidad
  where id = p_producto_id;
end;
$$;

grant execute on function registrar_uso_producto(uuid, uuid, numeric, uuid) to authenticated, service_role;
revoke execute on function registrar_uso_producto(uuid, uuid, numeric, uuid) from public;
revoke execute on function registrar_uso_producto(uuid, uuid, numeric, uuid) from anon;

-- Superseded 3-arg overload: the app will only ever call the 4-arg
-- version from here on, so close off the old one the same way
-- iniciar_chequeo/completar_checklist_chequeo superseded crear_chequeo.
revoke execute on function registrar_uso_producto(uuid, uuid, numeric) from authenticated;
```

- [ ] **Step 2: Apply the migration locally**

Run: `npx supabase db reset`
Expected: command exits 0, ends with "Finished supabase db reset".

- [ ] **Step 3: Write the integration test**

```typescript
// tests/integration/registrado-por-uso-productos.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Exercises registrar_uso_producto's new 4-arg signature through the real
// Data API path as an authenticated user, and confirms:
//   1. authenticated can call the new signature and it records registrado_por.
//   2. anon cannot call it (permission denied) — the class of bug this
//      repo has already reintroduced once via a missing revoke.
//   3. the superseded 3-arg signature is now rejected for authenticated too.

const url = process.env.SUPABASE_TEST_URL!;
const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;

const adminClient = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let authClient: SupabaseClient;
let testUserId: string;
let testVehiculoId: string;
let testEncargadoId: string;
let testChequeoId: string;
let testProductoId: string;

const TEST_EMAIL = `test-registrado-por-${Date.now()}@example.com`;
const TEST_PASSWORD = "test-password-123456";

beforeAll(async () => {
  const { data: userData, error: userError } = await adminClient.auth.admin.createUser({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (userError) throw userError;
  testUserId = userData.user!.id;

  const { data: vehiculoData, error: vehiculoError } = await adminClient
    .from("vehiculos")
    .insert({ placa: `RPU-${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select("id")
    .single();
  if (vehiculoError) throw vehiculoError;
  testVehiculoId = vehiculoData!.id;

  const { data: encargadoData, error: encargadoError } = await adminClient
    .from("encargados")
    .insert({ nombre: `Encargado RPU ${Date.now()}` })
    .select("id")
    .single();
  if (encargadoError) throw encargadoError;
  testEncargadoId = encargadoData!.id;

  const { data: chequeoData, error: chequeoError } = await adminClient
    .from("chequeos")
    .insert({
      vehiculo_id: testVehiculoId,
      tipo_servicio: "Lavado completo",
      registrado_por: testUserId,
      encargado_id: testEncargadoId,
    })
    .select("id")
    .single();
  if (chequeoError) throw chequeoError;
  testChequeoId = chequeoData!.id;

  const { data: productoData, error: productoError } = await adminClient
    .from("productos")
    .insert({ nombre: `Producto RPU ${Date.now()}`, unidad_medida: "ml", stock_actual: 100, stock_minimo: 0 })
    .select("id")
    .single();
  if (productoError) throw productoError;
  testProductoId = productoData!.id;

  const anonClientForSignIn = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, storageKey: "test-registrado-por-signin" },
  });
  const { data: signInData, error: signInError } = await anonClientForSignIn.auth.signInWithPassword({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;

  authClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, storageKey: "test-registrado-por-authed" },
    global: { headers: { Authorization: `Bearer ${signInData.session!.access_token}` } },
  });
});

afterAll(async () => {
  await adminClient.from("uso_productos").delete().eq("chequeo_id", testChequeoId);
  if (testChequeoId) await adminClient.from("chequeos").delete().eq("id", testChequeoId);
  if (testVehiculoId) await adminClient.from("vehiculos").delete().eq("id", testVehiculoId);
  if (testEncargadoId) await adminClient.from("encargados").delete().eq("id", testEncargadoId);
  if (testProductoId) await adminClient.from("productos").delete().eq("id", testProductoId);
  if (testUserId) await adminClient.auth.admin.deleteUser(testUserId);
});

describe("registrar_uso_producto(uuid, uuid, numeric, uuid) via the authenticated Data API path", () => {
  it("records registrado_por and decrements stock", async () => {
    const { error } = await authClient.rpc("registrar_uso_producto", {
      p_chequeo_id: testChequeoId,
      p_producto_id: testProductoId,
      p_cantidad: 5,
      p_registrado_por: testUserId,
    });
    expect(error).toBeNull();

    const { data: uso, error: usoError } = await adminClient
      .from("uso_productos")
      .select("registrado_por, cantidad")
      .eq("chequeo_id", testChequeoId)
      .single();
    expect(usoError).toBeNull();
    expect(uso?.registrado_por).toBe(testUserId);
    expect(uso?.cantidad).toBe(5);
  });

  it("rejects an anonymous caller with permission denied", async () => {
    const plainAnonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, storageKey: "test-registrado-por-anon" },
    });
    const { data, error } = await plainAnonClient.rpc("registrar_uso_producto", {
      p_chequeo_id: testChequeoId,
      p_producto_id: testProductoId,
      p_cantidad: 1,
      p_registrado_por: testUserId,
    });
    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toMatch(/permission denied/i);
  });

  it("rejects the superseded 3-arg signature for authenticated", async () => {
    const { data, error } = await authClient.rpc("registrar_uso_producto", {
      p_chequeo_id: testChequeoId,
      p_producto_id: testProductoId,
      p_cantidad: 1,
    });
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });
});
```

- [ ] **Step 4: Run the new test**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/registrado-por-uso-productos.test.ts`
Expected: all 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0020_registrado_por_uso_productos.sql tests/integration/registrado-por-uso-productos.test.ts
git commit -m "feat: track who registers product usage, add readable perfiles.email"
```

---

### Task 2: Domain layer — `nombreVisibleDeCorreo`, `registrarUsoProducto`, `listarUsosProductoDeChequeo`

**Files:**
- Create: `lib/domain/usuarios.ts`
- Create: `tests/unit/usuarios.test.ts`
- Modify: `lib/domain/productos.ts`
- Modify: `lib/domain/registroProductos.ts`

**Interfaces:**
- Consumes: RPC `registrar_uso_producto(uuid, uuid, numeric, uuid)` from Task 1.
- Produces: `nombreVisibleDeCorreo(email: string | null | undefined): string`; `registrarUsoProducto(supabase, chequeoId: string, productoId: string, cantidad: number, registradoPor: string): Promise<void>` (breaking signature change — 5 args now, was 4); `UsoProductoRegistrado` gains `registradoPorNombre: string`.

- [ ] **Step 1: Write `lib/domain/usuarios.ts`**

```typescript
const DOMINIO_INTERNO_SUFIJO = "@optimo.local";

export function nombreVisibleDeCorreo(email: string | null | undefined): string {
  if (!email) return "—";
  return email.endsWith(DOMINIO_INTERNO_SUFIJO)
    ? email.slice(0, -DOMINIO_INTERNO_SUFIJO.length)
    : email;
}
```

- [ ] **Step 2: Write `tests/unit/usuarios.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { nombreVisibleDeCorreo } from "@/lib/domain/usuarios";

describe("nombreVisibleDeCorreo", () => {
  it("strips the internal synthetic domain", () => {
    expect(nombreVisibleDeCorreo("cajera1@optimo.local")).toBe("cajera1");
  });

  it("passes through a real email unchanged", () => {
    expect(nombreVisibleDeCorreo("jcsuarez159@gmail.com")).toBe("jcsuarez159@gmail.com");
  });

  it("returns an em dash for null or undefined", () => {
    expect(nombreVisibleDeCorreo(null)).toBe("—");
    expect(nombreVisibleDeCorreo(undefined)).toBe("—");
  });
});
```

- [ ] **Step 3: Run the test**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/unit/usuarios.test.ts`
Expected: all 3 pass.

- [ ] **Step 4: Modify `lib/domain/productos.ts`**

Replace the existing `registrarUsoProducto`:

```typescript
export async function registrarUsoProducto(
  supabase: SupabaseClient,
  chequeoId: string,
  productoId: string,
  cantidad: number,
  registradoPor: string
): Promise<void> {
  if (cantidad <= 0) {
    throw new Error("La cantidad debe ser mayor a cero");
  }
  const { error } = await supabase.rpc("registrar_uso_producto", {
    p_chequeo_id: chequeoId,
    p_producto_id: productoId,
    p_cantidad: cantidad,
    p_registrado_por: registradoPor,
  });
  if (error) throw new Error(error.message);
}
```

(Do not touch `registrarEntradaProducto` in the same file — out of scope, unrelated to this change.)

- [ ] **Step 5: Modify `lib/domain/registroProductos.ts`**

Replace the existing `UsoProductoRegistrado` interface, `FilaUsoProducto` interface, and `listarUsosProductoDeChequeo` function:

```typescript
export interface UsoProductoRegistrado {
  productoNombre: string;
  unidadMedida: string;
  cantidad: number;
  registradoPorNombre: string;
}

interface FilaUsoProducto {
  cantidad: number;
  productos: { nombre: string; unidad_medida: string } | null;
  perfiles: { email: string | null } | null;
}

export async function listarUsosProductoDeChequeo(
  supabase: SupabaseClient,
  chequeoId: string
): Promise<UsoProductoRegistrado[]> {
  const { data, error } = await supabase
    .from("uso_productos")
    .select("cantidad, productos(nombre, unidad_medida), perfiles(email)")
    .eq("chequeo_id", chequeoId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const filas = (data ?? []) as unknown as FilaUsoProducto[];
  return filas.map((f) => ({
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    cantidad: f.cantidad,
    registradoPorNombre: nombreVisibleDeCorreo(f.perfiles?.email),
  }));
}
```

Add the import at the top of the file:

```typescript
import { nombreVisibleDeCorreo } from "@/lib/domain/usuarios";
```

- [ ] **Step 6: Run the full test suite to see what's now broken (expected — Task 3 fixes it)**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: several test files now fail because they still call `registrarUsoProducto` with only 4 arguments. This is expected — do NOT fix them in this task. List which files fail in your report; Task 3 fixes them.

- [ ] **Step 7: Commit**

```bash
git add lib/domain/usuarios.ts tests/unit/usuarios.test.ts lib/domain/productos.ts lib/domain/registroProductos.ts
git commit -m "feat: add nombreVisibleDeCorreo, thread registradoPor through registrarUsoProducto"
```

---

### Task 3: Fix every existing caller of `registrarUsoProducto`

**Files:**
- Modify: `app/productos/registrar/[chequeoId]/page.tsx`
- Modify: `tests/integration/chequeos-pendientes.test.ts`
- Modify: `tests/integration/movimientos-producto.test.ts`
- Modify: `tests/integration/productos.test.ts`
- Modify: `tests/integration/registro-productos.test.ts`
- Modify: `tests/unit/registrar-productos-form-page.test.tsx`

**Interfaces:**
- Consumes: `registrarUsoProducto` (5-arg signature) and `UsoProductoRegistrado.registradoPorNombre` from Task 2.

- [ ] **Step 1: Update `app/productos/registrar/[chequeoId]/page.tsx`**

Add the import:

```typescript
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
```

Add the hook call right after the existing `useParams` line:

```typescript
  const { user } = useCurrentUser();
```

Replace `handleSubmit`:

```typescript
  async function handleSubmit(usos: { productoId: string; cantidad: number }[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      for (const uso of usos) {
        if (!uso.productoId) continue;
        if (uso.cantidad <= 0) continue;
        await registrarUsoProducto(supabase, chequeoId, uso.productoId, uso.cantidad, user.id);
      }
      router.push("/productos/registrar");
    } catch (err) {
      setError((err as Error).message);
    }
  }
```

Update the "Productos ya registrados" list item line — change:

```typescript
              <li key={i} className="py-1 text-sm">
                {u.productoNombre} — {u.cantidad} {u.unidadMedida}
              </li>
```

To:

```typescript
              <li key={i} className="py-1 text-sm">
                {u.productoNombre} — {u.cantidad} {u.unidadMedida} — {u.registradoPorNombre}
              </li>
```

- [ ] **Step 2: Update `tests/integration/chequeos-pendientes.test.ts`**

Change both `registrarUsoProducto` calls (currently `registrarUsoProducto(supabase, chequeoId, productoId, 5)` and `registrarUsoProducto(supabase, chequeoId, productoId, 3)`, inside the `listarUsosProductoDeChequeo` describe block) to add `usuarioId` as the 5th argument:

```typescript
    await registrarUsoProducto(supabase, chequeoId, productoId, 5, usuarioId);
    await registrarUsoProducto(supabase, chequeoId, productoId, 3, usuarioId);
```

- [ ] **Step 3: Update `tests/integration/movimientos-producto.test.ts`**

Change the one `registrarUsoProducto` call:

```typescript
    await registrarUsoProducto(supabase, chequeoId, productoId, 5, usuarioId);
```

- [ ] **Step 4: Update `tests/integration/productos.test.ts`**

Change both calls in the `describe("registrarUsoProducto", ...)` block:

```typescript
  it("decrements stock and records the usage row", async () => {
    await registrarUsoProducto(supabase, chequeoId, productoId, 5, usuarioId);

    const { data } = await supabase.from("productos").select("stock_actual").eq("id", productoId).single();
    expect(data?.stock_actual).toBe(95);
  });

  it("keeps stock consistent under 10 concurrent uses of 1 unit each", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => registrarUsoProducto(supabase, chequeoId, productoId, 1, usuarioId))
    );

    const { data } = await supabase.from("productos").select("stock_actual").eq("id", productoId).single();
    expect(data?.stock_actual).toBe(85); // 95 - 10
  });
```

- [ ] **Step 5: Update `tests/integration/registro-productos.test.ts`**

Change the one call (inside the nested `describe("registrarUsoProducto refleja en listarChequeosRecientes", ...)` block, which has its own local `usuarioId` in scope):

```typescript
    await registrarUsoProducto(supabase, chequeoId, productoId, 3, usuarioId);
```

- [ ] **Step 6: Update `tests/unit/registrar-productos-form-page.test.tsx`**

Add a mock for `useCurrentUser` (the page now calls it) — add this alongside the other `vi.mock(...)` calls near the top of the file:

```typescript
vi.mock("@/lib/auth/useCurrentUser", () => ({
  useCurrentUser: () => ({ user: { id: "user-1" }, loading: false }),
}));
```

Update the assertion in the first test:

```typescript
    await waitFor(() =>
      expect(registrarUsoProducto).toHaveBeenCalledWith(expect.anything(), "chq-1", "prod-1", 120, "user-1")
    );
```

- [ ] **Step 7: Run the full test suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass — no more failures from the old 4-arg call sites.

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add "app/productos/registrar/[chequeoId]/page.tsx" tests/integration/chequeos-pendientes.test.ts tests/integration/movimientos-producto.test.ts tests/integration/productos.test.ts tests/integration/registro-productos.test.ts tests/unit/registrar-productos-form-page.test.tsx
git commit -m "fix: pass registradoPor at every registrarUsoProducto call site"
```

---

### Task 4: `historialChequeos` shows who registered each product; new `historialLavador`

**Files:**
- Modify: `lib/domain/reportes.ts`
- Create: `tests/integration/historial-lavador.test.ts`

**Interfaces:**
- Consumes: `nombreVisibleDeCorreo` from Task 2.
- Produces: `HistorialChequeo.productos[].registradoPorNombre: string` (extends the existing type); `HistorialLavadorChequeo`, `HistorialLavadorFalla`, `HistorialLavador` types; `historialLavador(supabase, lavadorId: string, desde: string, hasta: string): Promise<HistorialLavador>`.

- [ ] **Step 1: Add the import**

At the top of `lib/domain/reportes.ts`, add:

```typescript
import { nombreVisibleDeCorreo } from "@/lib/domain/usuarios";
```

- [ ] **Step 2: Extend `historialChequeos`**

Replace the `HistorialChequeo` interface's `productos` field type — change:

```typescript
  productos: { nombre: string; cantidad: number; unidadMedida: string }[];
```

To:

```typescript
  productos: { nombre: string; cantidad: number; unidadMedida: string; registradoPorNombre: string }[];
```

Replace the `FilaHistorialChequeo` interface's `uso_productos` field type — change:

```typescript
  uso_productos: {
    cantidad: number;
    productos: { nombre: string; unidad_medida: string } | null;
  }[];
```

To:

```typescript
  uso_productos: {
    cantidad: number;
    productos: { nombre: string; unidad_medida: string } | null;
    perfiles: { email: string | null } | null;
  }[];
```

In the `historialChequeos` function body, change the `.select(...)` call's embed string — find:

```typescript
       uso_productos(cantidad, productos(nombre, unidad_medida))`
```

Replace with:

```typescript
       uso_productos(cantidad, productos(nombre, unidad_medida), perfiles(email))`
```

Update the `productos:` mapping in the function's return statement — change:

```typescript
    productos: fila.uso_productos
      .filter((up) => up.productos)
      .map((up) => ({
        nombre: up.productos!.nombre,
        cantidad: up.cantidad,
        unidadMedida: up.productos!.unidad_medida,
      })),
```

To:

```typescript
    productos: fila.uso_productos
      .filter((up) => up.productos)
      .map((up) => ({
        nombre: up.productos!.nombre,
        cantidad: up.cantidad,
        unidadMedida: up.productos!.unidad_medida,
        registradoPorNombre: nombreVisibleDeCorreo(up.perfiles?.email),
      })),
```

- [ ] **Step 3: Add `historialLavador`**

Append at the end of the file:

```typescript
export interface HistorialLavadorChequeo {
  id: string;
  fecha: string;
  vehiculoPlaca: string;
  tipoServicio: string;
}

export interface HistorialLavadorFalla {
  id: string;
  descripcion: string;
  fecha: string;
  estado: "abierta" | "resuelta";
}

export interface HistorialLavador {
  totalChequeos: number;
  chequeos: HistorialLavadorChequeo[];
  fallas: HistorialLavadorFalla[];
}

interface FilaChequeoLavador {
  id: string;
  fecha_hora: string;
  tipo_servicio: string;
  vehiculos: { placa: string } | null;
}

export async function historialLavador(
  supabase: SupabaseClient,
  lavadorId: string,
  desde: string,
  hasta: string
): Promise<HistorialLavador> {
  const { data: vinculos, error: vinculosError } = await supabase
    .from("chequeo_lavadores")
    .select("chequeo_id")
    .eq("lavador_id", lavadorId);
  if (vinculosError) throw new Error(vinculosError.message);

  const chequeoIdsDelLavador = (vinculos ?? []).map((v) => v.chequeo_id as string);
  if (chequeoIdsDelLavador.length === 0) {
    return { totalChequeos: 0, chequeos: [], fallas: [] };
  }

  const { data: chequeosData, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id, fecha_hora, tipo_servicio, vehiculos(placa)")
    .in("id", chequeoIdsDelLavador)
    .gte("fecha_hora", desde)
    .lte("fecha_hora", hasta)
    .order("fecha_hora", { ascending: false });
  if (chequeosError) throw new Error(chequeosError.message);

  const filas = (chequeosData ?? []) as unknown as FilaChequeoLavador[];
  const chequeoIdsEnRango = filas.map((f) => f.id);

  let fallas: HistorialLavadorFalla[] = [];
  if (chequeoIdsEnRango.length > 0) {
    const { data: items, error: itemsError } = await supabase
      .from("chequeo_items")
      .select("id")
      .in("chequeo_id", chequeoIdsEnRango);
    if (itemsError) throw new Error(itemsError.message);

    const itemIds = (items ?? []).map((i) => i.id as string);
    if (itemIds.length > 0) {
      const { data: fallasData, error: fallasError } = await supabase
        .from("fallas")
        .select("id, descripcion, fecha, estado")
        .in("chequeo_item_id", itemIds);
      if (fallasError) throw new Error(fallasError.message);
      fallas = (fallasData ?? []) as HistorialLavadorFalla[];
    }
  }

  return {
    totalChequeos: filas.length,
    chequeos: filas.map((f) => ({
      id: f.id,
      fecha: f.fecha_hora,
      vehiculoPlaca: f.vehiculos?.placa ?? "—",
      tipoServicio: f.tipo_servicio,
    })),
    fallas,
  };
}
```

- [ ] **Step 4: Write the integration test**

```typescript
// tests/integration/historial-lavador.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
import { historialLavador } from "@/lib/domain/reportes";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let encargadoId: string;
let lavadorA: string;
let lavadorB: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `HL${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `historial-lavador-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado HL ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: lavA } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador HL-A ${Date.now()}` })
    .select()
    .single();
  lavadorA = lavA!.id;

  const { data: lavB } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador HL-B ${Date.now()}` })
    .select()
    .single();
  lavadorB = lavB!.id;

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
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
  if (lavadorA) await supabase.from("lavadores").delete().eq("id", lavadorA);
  if (lavadorB) await supabase.from("lavadores").delete().eq("id", lavadorB);
  if (usuarioId) await supabase.auth.admin.deleteUser(usuarioId);
});

describe("historialLavador", () => {
  it("only returns the given lavador's own chequeos and fallas, with a matching totalChequeos", async () => {
    const chequeoA = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorA],
      encargadoId,
    });
    createdChequeoIds.push(chequeoA);
    await completarChecklistChequeo(
      supabase,
      chequeoA,
      usuarioId,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i === 0 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i === 0 ? "Falla de prueba lavador A" : undefined,
      }))
    );

    const chequeoB = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado básico",
      registradoPor: usuarioId,
      lavadores: [lavadorB],
      encargadoId,
    });
    createdChequeoIds.push(chequeoB);
    await completarChecklistChequeo(
      supabase,
      chequeoB,
      usuarioId,
      puntoIds.map((puntoChecklistId) => ({ puntoChecklistId, resultado: "excelente" as const }))
    );

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const historialA = await historialLavador(supabase, lavadorA, desde, hasta);
    expect(historialA.totalChequeos).toBe(1);
    expect(historialA.chequeos.some((c) => c.id === chequeoA)).toBe(true);
    expect(historialA.chequeos.some((c) => c.id === chequeoB)).toBe(false);
    expect(historialA.fallas.some((f) => f.descripcion === "Falla de prueba lavador A")).toBe(true);

    const historialB = await historialLavador(supabase, lavadorB, desde, hasta);
    expect(historialB.totalChequeos).toBe(1);
    expect(historialB.chequeos.some((c) => c.id === chequeoB)).toBe(true);
    expect(historialB.chequeos.some((c) => c.id === chequeoA)).toBe(false);
    expect(historialB.fallas).toHaveLength(0);
  });

  it("returns zero chequeos for a lavador with no history", async () => {
    const { data: lavSolo } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador HL-Solo ${Date.now()}` })
      .select()
      .single();

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const historial = await historialLavador(supabase, lavSolo!.id, desde, hasta);

    expect(historial).toEqual({ totalChequeos: 0, chequeos: [], fallas: [] });

    await supabase.from("lavadores").delete().eq("id", lavSolo!.id);
  });
});
```

- [ ] **Step 5: Run the tests**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/historial-lavador.test.ts`
Expected: both tests pass.

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass, including `tests/integration/reportes.test.ts`'s existing `historialChequeos` test (it should still pass — the new `registradoPorNombre` field is additive, not a breaking change to any existing assertion, since that test uses `.toHaveLength`/property-spot-checks, not an exact-object-equality check — verify this is actually true by reading that test before assuming; if it does an exact match, add the new field to its expected object instead of leaving it broken).

- [ ] **Step 6: Commit**

```bash
git add lib/domain/reportes.ts tests/integration/historial-lavador.test.ts
git commit -m "feat: show who registered each product in historialChequeos, add historialLavador"
```

---

### Task 5: New page — `/reportes/lavadores`

**Files:**
- Create: `components/LavadorHistorialFiltros.tsx`
- Create: `app/reportes/lavadores/page.tsx`

**Interfaces:**
- Consumes: `historialLavador` (Task 4), `listarActivos` (pre-existing), `calcularRangoPeriodo`/`PERIODOS_VALIDOS`/`Periodo` (pre-existing, from `@/lib/domain/periodo`), `BackLink` (pre-existing).

- [ ] **Step 1: Create `components/LavadorHistorialFiltros.tsx`**

```typescript
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { PERIODOS_VALIDOS, type Periodo } from "@/lib/domain/periodo";
import type { Lavador } from "@/lib/domain/types";

const OPCIONES_PERIODO: { valor: Periodo; etiqueta: string }[] = [
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "semana", etiqueta: "Esta semana" },
  { valor: "mes", etiqueta: "Este mes" },
  { valor: "anio", etiqueta: "Este año" },
];

export function LavadorHistorialFiltros({ lavadores }: { lavadores: Lavador[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const lavadorId = searchParams.get("lavadorId") ?? "";
  const periodoParam = searchParams.get("periodo") ?? "";
  const periodoActivo: Periodo = (PERIODOS_VALIDOS as readonly string[]).includes(periodoParam)
    ? (periodoParam as Periodo)
    : "mes";

  function navegar(nuevoLavadorId: string, nuevoPeriodo: Periodo) {
    const params = new URLSearchParams();
    if (nuevoLavadorId) params.set("lavadorId", nuevoLavadorId);
    params.set("periodo", nuevoPeriodo);
    router.push(`/reportes/lavadores?${params.toString()}`);
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="lavador-filtro">Lavador</label>
        <select
          id="lavador-filtro"
          value={lavadorId}
          onChange={(e) => navegar(e.target.value, periodoActivo)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Seleccione un lavador</option>
          {lavadores.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nombre}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        {OPCIONES_PERIODO.map((op) => (
          <button
            key={op.valor}
            type="button"
            aria-pressed={op.valor === periodoActivo}
            onClick={() => navegar(lavadorId, op.valor)}
            className={
              op.valor === periodoActivo
                ? "rounded bg-brand px-3 py-1 font-medium text-black"
                : "rounded border px-3 py-1"
            }
          >
            {op.etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create `app/reportes/lavadores/page.tsx`**

```typescript
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { historialLavador } from "@/lib/domain/reportes";
import { listarActivos } from "@/lib/domain/catalogos";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";
import { LavadorHistorialFiltros } from "@/components/LavadorHistorialFiltros";
import { BackLink } from "@/components/BackLink";
import type { Lavador } from "@/lib/domain/types";

export default async function HistorialLavadorPage({
  searchParams,
}: {
  searchParams: Promise<{ lavadorId?: string; periodo?: string }>;
}) {
  const { lavadorId, periodo } = await searchParams;
  const supabase = await createServerSupabaseClient();

  let lavadores: Lavador[];
  try {
    lavadores = await listarActivos<Lavador>(supabase.from.bind(supabase), "lavadores", "nombre");
  } catch {
    return (
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <BackLink />
        <h1 className="text-xl font-semibold">Historial por lavador</h1>
        <p className="text-red-600">No se pudieron cargar los lavadores. Intenta de nuevo más tarde.</p>
      </main>
    );
  }

  const { desde, hasta } = calcularRangoPeriodo(periodo ?? "mes");

  let historial: Awaited<ReturnType<typeof historialLavador>> | null = null;
  if (lavadorId) {
    try {
      historial = await historialLavador(supabase, lavadorId, desde, hasta);
    } catch {
      return (
        <main className="mx-auto max-w-3xl space-y-4 p-4">
          <BackLink />
          <h1 className="text-xl font-semibold">Historial por lavador</h1>
          <p className="text-red-600">No se pudo cargar el historial de este lavador.</p>
        </main>
      );
    }
  }

  const lavadorSeleccionado = lavadores.find((l) => l.id === lavadorId);

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Historial por lavador</h1>
      <LavadorHistorialFiltros lavadores={lavadores} />
      {!historial ? (
        <p className="text-sm text-gray-600">Selecciona un lavador para ver su historial.</p>
      ) : (
        <>
          <p className="text-sm text-gray-600">
            {lavadorSeleccionado?.nombre}: {historial.totalChequeos} vehículo(s) lavado(s) en este periodo.
          </p>
          <section>
            <h2 className="mb-2 text-lg font-medium">Vehículos lavados</h2>
            {historial.chequeos.length === 0 ? (
              <p className="text-sm text-gray-600">Sin chequeos en este periodo.</p>
            ) : (
              <ul className="divide-y">
                {historial.chequeos.map((c) => (
                  <li key={c.id} className="py-2">
                    {new Date(c.fecha).toLocaleString("es-VE", { timeZone: "America/Caracas" })} —{" "}
                    {c.vehiculoPlaca} — {c.tipoServicio}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-2 text-lg font-medium">Fallas reportadas</h2>
            {historial.fallas.length === 0 ? (
              <p className="text-sm text-gray-600">Sin fallas en este periodo.</p>
            ) : (
              <ul className="divide-y">
                {historial.fallas.map((f) => (
                  <li key={f.id} className="py-2">
                    {new Date(f.fecha).toLocaleDateString("es-VE")} — {f.descripcion} ({f.estado})
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
```

- [ ] **Step 3: Type check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds; `/reportes/lavadores` appears in the route table.

- [ ] **Step 4: Run the full test suite**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add components/LavadorHistorialFiltros.tsx app/reportes/lavadores/
git commit -m "feat: add historial-por-lavador page"
```

---

### Task 6: Wire into `/reportes`

**Files:**
- Modify: `app/reportes/page.tsx`

**Interfaces:**
- Consumes: `historialChequeos`'s extended `productos[].registradoPorNombre` (Task 4, already flows through automatically since `historialChequeos`'s return type changed — this task only needs to render it).

- [ ] **Step 1: Update the "Historial de vehículos" table's product-list rendering**

Change:

```tsx
                    <td className="py-1">
                      {h.productos.length === 0
                        ? "—"
                        : h.productos
                            .map((p) => `${p.nombre} (${p.cantidad} ${p.unidadMedida})`)
                            .join(", ")}
                    </td>
```

To:

```tsx
                    <td className="py-1">
                      {h.productos.length === 0
                        ? "—"
                        : h.productos
                            .map((p) => `${p.nombre} (${p.cantidad} ${p.unidadMedida}) — ${p.registradoPorNombre}`)
                            .join(", ")}
                    </td>
```

- [ ] **Step 2: Add a link to the new lavador drill-down page**

Add the import:

```typescript
import Link from "next/link";
```

(Check first — `app/reportes/page.tsx` may not currently import `Link` at all; if it already does, don't duplicate the import line.)

Right after the closing `</section>` of "Mejor lavador (más Excelente)" and before the "Fallas más frecuentes por punto" section, add:

```tsx
      <Link href="/reportes/lavadores" className="text-sm text-brand underline">
        Ver detalle por lavador →
      </Link>
```

- [ ] **Step 3: Type check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 4: Run the full test suite one final time**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/reportes/page.tsx
git commit -m "feat: show who registered each product and link to historial por lavador on /reportes"
```
