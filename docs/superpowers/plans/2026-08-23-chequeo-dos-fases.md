# Chequeo en dos fases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split chequeo creation into "iniciar chequeo" (vehículo + lavadores + encargado, saved immediately) and "completar checklist" (the 14-point evaluation, submitted later against the same chequeo), so cashiers can register product usage while the wash is still in progress.

**Architecture:** Two new Postgres RPCs (`iniciar_chequeo`, `completar_checklist_chequeo`) replace the current all-in-one `crear_chequeo`. Two new domain functions wrap them. A new "chequeos pendientes" page lets the encargado find and complete a chequeo whose checklist is still missing. The product-registration page gains a read-only list of what's already been registered, so a cashier returning to add more can see prior entries.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (Postgres/Auth), Zod, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-23-chequeo-dos-fases-design.md`

## Global Constraints

- Migrations are immutable history — never edit an already-applied migration file. This plan's only migration is new: `supabase/migrations/0018_chequeo_dos_fases.sql`.
- Every RPC uses `security definer` + `set search_path = public, pg_temp` (matches every existing function in this codebase).
- Grant new functions to `authenticated, service_role` only — never `anon` (see `0016`/`0017`, which revoke `anon` execute on the old functions for the same reason).
- The checklist is still submitted as one complete unit of exactly 14 items — no partial/point-by-point saving.
- Every form in this codebase wraps its submit handler in `useSubmitOnce` and shows errors via `error.message` → `setError(...)` → `{error && <p className="text-red-600">{error}</p>}`. Follow this exactly; do not invent a different error-handling pattern.
- Every interior page (everything except `/`, `/login`) starts with `<BackLink />` (`components/BackLink.tsx`, already exists — `import { BackLink } from "@/components/BackLink";`).
- Run tests with `npx dotenv -e .env.test.local -- npm test` (loads `SUPABASE_TEST_URL`/`SUPABASE_TEST_SERVICE_ROLE_KEY`/`SUPABASE_TEST_ANON_KEY` for the integration suite against local Supabase). Local Supabase must be running (`npx supabase status`; if not running, `npx supabase start` — Docker must be on PATH: `export PATH="/c/Users/Usuario/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH"`). Apply the new migration locally before running tests: `npx supabase db reset` (or `npx supabase migration up` if you don't want to wipe local data).

---

### Task 1: Database migration — `iniciar_chequeo` and `completar_checklist_chequeo`

**Files:**
- Create: `supabase/migrations/0018_chequeo_dos_fases.sql`
- Create (renames + rewrites): `tests/integration/completar-checklist-fallas.test.ts`
- Delete: `tests/integration/crear-chequeo-fallas.test.ts` (superseded by the file above — same coverage, updated to the new RPCs, plus a new case for the double-completion guard)

**Interfaces:**
- Produces: SQL functions `iniciar_chequeo(uuid, text, uuid, uuid[], uuid, text) returns uuid` and `completar_checklist_chequeo(uuid, uuid, jsonb) returns void`, both granted to `authenticated, service_role`. `authenticated`'s EXECUTE on the old `crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text)` is revoked (the function itself stays defined — migrations are immutable history).

- [ ] **Step 1: Write the migration file**

```sql
-- supabase/migrations/0018_chequeo_dos_fases.sql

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

revoke execute on function crear_chequeo(uuid, text, uuid, uuid[], jsonb, uuid, text) from authenticated;
```

- [ ] **Step 2: Apply the migration locally**

Run: `npx supabase db reset` (from the repo root; requires Docker on PATH — see Global Constraints). This re-runs every migration including the new `0018` on a fresh local database.

Expected: command exits 0, output ends with "Finished supabase db reset".

- [ ] **Step 3: Delete the superseded test file**

```bash
git rm tests/integration/crear-chequeo-fallas.test.ts
```

- [ ] **Step 4: Write the new integration test file**

```typescript
// tests/integration/completar-checklist-fallas.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Exercises iniciar_chequeo / completar_checklist_chequeo through the real
// Data API path (RPC over PostgREST) as an authenticated user, not via
// direct SQL as a superuser — this is the only way to catch a missing
// GRANT. Covers:
//   1. completar_checklist_chequeo creates a linked fallas row for a
//      "corregir" item with a description.
//   2. It rejects a "corregir" item with a blank descripcion_falla.
//   3. It rejects an empty p_items array.
//   4. It rejects completing the same chequeo's checklist twice.

const url = process.env.SUPABASE_TEST_URL!;
const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;

const adminClient = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let authClient: SupabaseClient;
let testUserId: string;
let testVehiculoId: string;
let testPuntoId: string;
let testLavadorId: string;
let testEncargadoId: string;
const createdChequeoIds: string[] = [];

const TEST_EMAIL = `test-completar-checklist-${Date.now()}@example.com`;
const TEST_PASSWORD = "test-password-123456";

async function iniciarChequeoRpc() {
  const { data, error } = await authClient.rpc("iniciar_chequeo", {
    p_vehiculo_id: testVehiculoId,
    p_tipo_servicio: "completo",
    p_registrado_por: testUserId,
    p_lavadores: [testLavadorId],
    p_encargado_id: testEncargadoId,
  });
  if (error) throw error;
  const chequeoId = data as unknown as string;
  createdChequeoIds.push(chequeoId);
  return chequeoId;
}

beforeAll(async () => {
  const { data: userData, error: userError } =
    await adminClient.auth.admin.createUser({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      email_confirm: true,
    });
  if (userError) throw userError;
  testUserId = userData.user!.id;

  const { data: vehiculoData, error: vehiculoError } = await adminClient
    .from("vehiculos")
    .insert({ placa: `TST-${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select("id")
    .single();
  if (vehiculoError) throw vehiculoError;
  testVehiculoId = vehiculoData!.id;

  const { data: lavadorData, error: lavadorError } = await adminClient
    .from("lavadores")
    .insert({ nombre: `Lavador CCF ${Date.now()}` })
    .select("id")
    .single();
  if (lavadorError) throw lavadorError;
  testLavadorId = lavadorData!.id;

  const { data: encargadoData, error: encargadoError } = await adminClient
    .from("encargados")
    .insert({ nombre: `Encargado CCF ${Date.now()}` })
    .select("id")
    .single();
  if (encargadoError) throw encargadoError;
  testEncargadoId = encargadoData!.id;

  const { data: puntoData, error: puntoError } = await adminClient
    .from("puntos_checklist")
    .select("id")
    .eq("nombre", "Vidrios")
    .single();
  if (puntoError) throw puntoError;
  testPuntoId = puntoData!.id;

  const anonClientForSignIn = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      storageKey: "test-completar-checklist-signin",
    },
  });
  const { data: signInData, error: signInError } =
    await anonClientForSignIn.auth.signInWithPassword({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });
  if (signInError) throw signInError;

  authClient = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      storageKey: "test-completar-checklist-authed",
    },
    global: {
      headers: {
        Authorization: `Bearer ${signInData.session!.access_token}`,
      },
    },
  });
});

afterAll(async () => {
  for (const chequeoId of createdChequeoIds) {
    const { data: items } = await adminClient
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    const itemIds = (items ?? []).map((i) => i.id);
    if (itemIds.length > 0) {
      await adminClient.from("fallas").delete().in("chequeo_item_id", itemIds);
    }
    await adminClient.from("chequeos").delete().eq("id", chequeoId);
  }
  if (testVehiculoId) {
    await adminClient.from("vehiculos").delete().eq("id", testVehiculoId);
  }
  if (testLavadorId) {
    await adminClient.from("lavadores").delete().eq("id", testLavadorId);
  }
  if (testEncargadoId) {
    await adminClient.from("encargados").delete().eq("id", testEncargadoId);
  }
  if (testUserId) {
    await adminClient.auth.admin.deleteUser(testUserId);
  }
});

describe("completar_checklist_chequeo RPC via the authenticated Data API path", () => {
  it("creates a linked fallas row when a checklist item is marked corregir with a description", async () => {
    const chequeoId = await iniciarChequeoRpc();
    const descripcion = "Vidrio delantero rayado";

    const { data, error: rpcError } = await authClient.rpc(
      "completar_checklist_chequeo",
      {
        p_chequeo_id: chequeoId,
        p_registrado_por: testUserId,
        p_items: [
          {
            punto_checklist_id: testPuntoId,
            resultado: "corregir",
            descripcion_falla: descripcion,
          },
        ],
      }
    );

    expect(rpcError).toBeNull();
    void data;

    const { data: item, error: itemError } = await authClient
      .from("chequeo_items")
      .select("id, resultado")
      .eq("chequeo_id", chequeoId)
      .single();
    expect(itemError).toBeNull();
    expect(item!.resultado).toBe("corregir");

    const { data: falla, error: fallaError } = await authClient
      .from("fallas")
      .select("descripcion, chequeo_item_id, estado")
      .eq("chequeo_item_id", item!.id)
      .single();

    expect(fallaError).toBeNull();
    expect(falla).not.toBeNull();
    expect(falla!.descripcion).toBe(descripcion);
    expect(falla!.chequeo_item_id).toBe(item!.id);
    expect(falla!.estado).toBe("abierta");
  });

  it("rejects a corregir item with a blank descripcion_falla", async () => {
    const chequeoId = await iniciarChequeoRpc();

    const { data, error } = await authClient.rpc("completar_checklist_chequeo", {
      p_chequeo_id: chequeoId,
      p_registrado_por: testUserId,
      p_items: [
        {
          punto_checklist_id: testPuntoId,
          resultado: "corregir",
          descripcion_falla: "",
        },
      ],
    });

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toContain(
      "Debe indicar una descripción de falla para cada punto marcado como Corregir"
    );
  });

  it("rejects an empty p_items array", async () => {
    const chequeoId = await iniciarChequeoRpc();

    const { data, error } = await authClient.rpc("completar_checklist_chequeo", {
      p_chequeo_id: chequeoId,
      p_registrado_por: testUserId,
      p_items: [],
    });

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toContain("Debe evaluar al menos un punto del checklist");
  });

  it("rejects completing the checklist twice for the same chequeo", async () => {
    const chequeoId = await iniciarChequeoRpc();

    const { error: firstError } = await authClient.rpc("completar_checklist_chequeo", {
      p_chequeo_id: chequeoId,
      p_registrado_por: testUserId,
      p_items: [
        {
          punto_checklist_id: testPuntoId,
          resultado: "excelente",
        },
      ],
    });
    expect(firstError).toBeNull();

    const { data, error } = await authClient.rpc("completar_checklist_chequeo", {
      p_chequeo_id: chequeoId,
      p_registrado_por: testUserId,
      p_items: [
        {
          punto_checklist_id: testPuntoId,
          resultado: "excelente",
        },
      ],
    });

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toContain("Este chequeo ya tiene el checklist completado");
  });
});
```

- [ ] **Step 5: Run the new test**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/completar-checklist-fallas.test.ts`
Expected: 4 tests pass.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0018_chequeo_dos_fases.sql tests/integration/completar-checklist-fallas.test.ts
git rm tests/integration/crear-chequeo-fallas.test.ts
git commit -m "feat: add iniciar_chequeo and completar_checklist_chequeo RPCs"
```

---

### Task 2: Domain layer — `iniciarChequeo`, `completarChecklistChequeo`

**Files:**
- Modify: `lib/domain/types.ts`
- Modify: `lib/domain/validation.ts`
- Modify: `lib/domain/chequeos.ts`
- Modify: `tests/unit/validation.test.ts`
- Modify: `tests/integration/chequeos.test.ts`

**Interfaces:**
- Consumes: RPCs `iniciar_chequeo`, `completar_checklist_chequeo` from Task 1.
- Produces: `IniciarChequeoInput` type; `iniciarChequeoSchema`, `completarChecklistSchema` (Zod); `iniciarChequeo(supabase, input: IniciarChequeoInput): Promise<string>`; `completarChecklistChequeo(supabase, chequeoId: string, registradoPor: string, items: ChequeoItemInput[]): Promise<void>`. `CrearChequeoInput`, `crearChequeoSchema`, and `crearChequeo` are removed (nothing calls them after this task).

- [ ] **Step 1: Update `lib/domain/types.ts`**

Replace the `CrearChequeoInput` interface (currently lines 59-67) with:

```typescript
export interface IniciarChequeoInput {
  vehiculoId: string;
  tipoServicio: string;
  registradoPor: string;
  lavadores: string[];
  encargadoId: string;
  notasPertenencias?: string;
}
```

- [ ] **Step 2: Update `lib/domain/validation.ts`**

Replace `crearChequeoSchema` (currently lines 31-58) with:

```typescript
export const iniciarChequeoSchema = z.object({
  vehiculoId: z.string().min(1),
  tipoServicio: z.string().min(1, "El tipo de servicio es obligatorio"),
  registradoPor: z.string().min(1),
  lavadores: z.array(z.string()).min(1, "Debe indicar al menos un lavador"),
  encargadoId: z.string().min(1, "Debe indicar un encargado"),
  notasPertenencias: z.string().optional(),
});

export const completarChecklistSchema = z.object({
  items: z
    .array(
      z.object({
        puntoChecklistId: z.string().min(1),
        resultado: z.enum(["excelente", "corregir"]),
        descripcionFalla: z.string().optional(),
      })
    )
    .length(14, "Debe evaluar los 14 puntos del checklist")
    .superRefine((items, ctx) => {
      items.forEach((item, index) => {
        if (item.resultado === "corregir" && !item.descripcionFalla?.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Debe describir la falla para cada punto marcado como Corregir",
            path: [index, "descripcionFalla"],
          });
        }
      });
    }),
});
```

- [ ] **Step 3: Update `lib/domain/validation.test.ts` (actually `tests/unit/validation.test.ts`)**

Replace the `import` line and the whole `describe("crearChequeoSchema", ...)` block:

```typescript
import { fallaSchema, iniciarChequeoSchema, completarChecklistSchema } from "@/lib/domain/validation";
```

```typescript
describe("iniciarChequeoSchema", () => {
  const basePayload = {
    vehiculoId: "veh-1",
    tipoServicio: "completo",
    registradoPor: "user-1",
    lavadores: ["lavador-1"],
    encargadoId: "encargado-1",
  };

  it("accepts a valid payload without notasPertenencias", () => {
    const result = iniciarChequeoSchema.safeParse(basePayload);
    expect(result.success).toBe(true);
  });

  it("rejects a payload with zero lavadores", () => {
    const result = iniciarChequeoSchema.safeParse({ ...basePayload, lavadores: [] });
    expect(result.success).toBe(false);
  });

  it("rejects a payload with a blank encargadoId", () => {
    const result = iniciarChequeoSchema.safeParse({ ...basePayload, encargadoId: "" });
    expect(result.success).toBe(false);
  });
});

// Builds a valid completarChecklistSchema payload: 14 checklist items, all
// "excelente". Tests override the item at `overrideIndex` to exercise the
// "corregir" branch.
function buildChecklistPayload(overrideIndex?: number, overrideItem?: Record<string, unknown>) {
  const items = Array.from({ length: 14 }, (_, index) => {
    if (overrideIndex !== undefined && index === overrideIndex) {
      return {
        puntoChecklistId: `punto-${index + 1}`,
        resultado: "excelente",
        ...overrideItem,
      };
    }
    return {
      puntoChecklistId: `punto-${index + 1}`,
      resultado: "excelente",
    };
  });

  return { items };
}

describe("completarChecklistSchema", () => {
  it("rejects a corregir item with a blank descripcionFalla", () => {
    const payload = buildChecklistPayload(0, {
      resultado: "corregir",
      descripcionFalla: "",
    });
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("rejects a corregir item with a missing descripcionFalla", () => {
    const payload = buildChecklistPayload(0, {
      resultado: "corregir",
    });
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("accepts a corregir item with a non-empty descripcionFalla", () => {
    const payload = buildChecklistPayload(0, {
      resultado: "corregir",
      descripcionFalla: "Rayón en el guardafango",
    });
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it("accepts an all-excelente checklist with no descripcionFalla anywhere", () => {
    const payload = buildChecklistPayload();
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it("rejects a checklist with fewer than 14 items", () => {
    const payload = { items: buildChecklistPayload().items.slice(0, 13) };
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 4: Run the unit tests to see them fail (imports don't exist yet is fine — they will after Step 2; this step confirms the old `crearChequeoSchema` tests are gone)**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/unit/validation.test.ts`
Expected: PASS (Steps 2 and 3 together already make this green — there is no red state to observe here since the schema and its test are written together).

- [ ] **Step 5: Rewrite `lib/domain/chequeos.ts`**

```typescript
import type { SupabaseClient } from "@supabase/supabase-js";
import { iniciarChequeoSchema, completarChecklistSchema } from "@/lib/domain/validation";
import type { ChequeoItemInput, IniciarChequeoInput } from "@/lib/domain/types";

export async function iniciarChequeo(
  supabase: SupabaseClient,
  input: IniciarChequeoInput
): Promise<string> {
  const parsed = iniciarChequeoSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de chequeo inválidos");
  }

  const { data, error } = await supabase.rpc("iniciar_chequeo", {
    p_vehiculo_id: input.vehiculoId,
    p_tipo_servicio: input.tipoServicio,
    p_registrado_por: input.registradoPor,
    p_lavadores: input.lavadores,
    p_encargado_id: input.encargadoId,
    p_notas_pertenencias: input.notasPertenencias ?? null,
  });

  if (error) throw new Error(error.message);
  return data as string;
}

export async function completarChecklistChequeo(
  supabase: SupabaseClient,
  chequeoId: string,
  registradoPor: string,
  items: ChequeoItemInput[]
): Promise<void> {
  const parsed = completarChecklistSchema.safeParse({ items });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Checklist inválido");
  }

  const { error } = await supabase.rpc("completar_checklist_chequeo", {
    p_chequeo_id: chequeoId,
    p_registrado_por: registradoPor,
    p_items: items.map((item) => ({
      punto_checklist_id: item.puntoChecklistId,
      resultado: item.resultado,
      descripcion_falla: item.descripcionFalla ?? null,
    })),
  });

  if (error) throw new Error(error.message);
}
```

- [ ] **Step 6: Rewrite `tests/integration/chequeos.test.ts`**

```typescript
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let lavadorId: string;
let encargadoId: string;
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

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado CT ${Date.now()}` })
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
  if (encargadoId) {
    await supabase.from("encargados").delete().eq("id", encargadoId);
  }
  if (usuarioId) {
    await supabase.auth.admin.deleteUser(usuarioId);
  }
});

describe("iniciarChequeo", () => {
  it("creates a chequeo with its lavadores and zero checklist items", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });

    expect(chequeoId).toBeTruthy();
    createdChequeoIds.push(chequeoId);

    const { data: items } = await supabase
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    expect(items).toHaveLength(0);

    const { data: lavadores } = await supabase
      .from("chequeo_lavadores")
      .select("lavador_id")
      .eq("chequeo_id", chequeoId);
    expect(lavadores).toEqual([{ lavador_id: lavadorId }]);
  });

  it("rejects a chequeo with zero lavadores before calling the database", async () => {
    await expect(
      iniciarChequeo(supabase, {
        vehiculoId,
        tipoServicio: "Lavado completo",
        registradoPor: usuarioId,
        lavadores: [],
        encargadoId,
      })
    ).rejects.toThrow(/al menos un lavador/i);
  });
});

describe("completarChecklistChequeo", () => {
  it("adds the 14 checklist items to an already-iniciado chequeo", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      usuarioId,
      puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      }))
    );

    const { data: items } = await supabase
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    expect(items).toHaveLength(14);
  });

  it("rejects completing the checklist a second time for the same chequeo", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    const items = puntoIds.map((puntoChecklistId) => ({
      puntoChecklistId,
      resultado: "excelente" as const,
    }));

    await completarChecklistChequeo(supabase, chequeoId, usuarioId, items);

    await expect(
      completarChecklistChequeo(supabase, chequeoId, usuarioId, items)
    ).rejects.toThrow(/ya tiene el checklist completado/i);
  });
});
```

- [ ] **Step 7: Run the tests**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/unit/validation.test.ts tests/integration/chequeos.test.ts`
Expected: all tests pass.

- [ ] **Step 8: Commit**

```bash
git add lib/domain/types.ts lib/domain/validation.ts lib/domain/chequeos.ts tests/unit/validation.test.ts tests/integration/chequeos.test.ts
git commit -m "feat: split crearChequeo into iniciarChequeo and completarChecklistChequeo"
```

---

### Task 3: Fix existing tests that used `crearChequeo` as fixture setup

**Files:**
- Modify: `tests/integration/chequeo-encargado.test.ts`
- Modify: `tests/integration/reportes.test.ts`
- Modify: `tests/integration/lavadores-roster.test.ts`

**Interfaces:**
- Consumes: `iniciarChequeo`, `completarChecklistChequeo` from Task 2.

- [ ] **Step 1: Update `tests/integration/chequeo-encargado.test.ts`**

Change the import (currently line 3) — this file's tests only need `iniciarChequeo`:

```typescript
import { iniciarChequeo } from "@/lib/domain/chequeos";
```

Replace the first test (currently lines 64-86):

```typescript
  it("crear_chequeo guarda el encargado_id indicado", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorId],
      encargadoId,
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
```

Replace the second test (currently lines 88-102):

```typescript
  it("rechaza un chequeo sin encargado antes de llamar a la base de datos", async () => {
    await expect(
      iniciarChequeo(supabase, {
        vehiculoId,
        tipoServicio: "Lavado completo",
        registradoPor: registradorId,
        lavadores: [lavadorId],
        encargadoId: "",
      })
    ).rejects.toThrow(/encargado/i);
  });
```

- [ ] **Step 2: Update `tests/integration/reportes.test.ts` — import**

Change (currently line 3):

```typescript
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
```

- [ ] **Step 3: Update the `rankingFallasPorLavador` test (currently lines 113-134)**

```typescript
  it("counts one failure per lavador when they worked together on the same chequeo", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorA, lavadorB],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      registradorId,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i === 0 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i === 0 ? "Retrovisor izquierdo roto" : undefined,
      }))
    );

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    const entradaA = ranking.find((r) => r.lavadorId === lavadorA);
    const entradaB = ranking.find((r) => r.lavadorId === lavadorB);
    expect(entradaA?.total).toBe(1);
    expect(entradaB?.total).toBe(1);
  });
```

- [ ] **Step 4: Update the "several corregir items" test (currently lines 158-183)**

```typescript
  it("counts one failure per corregir item for every lavador on that chequeo", async () => {
    // Two points marked "corregir" on a single chequeo produce two `fallas`
    // rows, and each falla contributes +1 to every lavador who worked that
    // chequeo — so two shared lavadores each end up at 2, not 1. This is the
    // intended reading of "one failure per lavador per corregir item"; the
    // test exists to pin the behaviour down, since it was previously untested
    // and the spec was ambiguous about it.
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorC, lavadorD],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      registradorId,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i < 2 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i < 2 ? `Falla registrada en el punto ${i + 1}` : undefined,
      }))
    );

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    expect(ranking.find((r) => r.lavadorId === lavadorC)?.total).toBe(2);
    expect(ranking.find((r) => r.lavadorId === lavadorD)?.total).toBe(2);
  });
```

- [ ] **Step 5: Update the `rankingExcelenciaPorLavador` test (currently lines 362-381)**

```typescript
  it("cuenta un excelente por cada lavador del chequeo, sumando entre varios puntos", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId2,
      lavadores: [lavadorE, lavadorF],
      encargadoId,
    });
    createdIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      registradorId2,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i < 3 ? ("excelente" as const) : ("corregir" as const),
        descripcionFalla: i < 3 ? undefined : `Falla en punto ${i + 1}`,
      }))
    );

    const ranking = await rankingExcelenciaPorLavador(supabase, null, null);

    expect(ranking.find((r) => r.lavadorId === lavadorE)?.total).toBe(3);
    expect(ranking.find((r) => r.lavadorId === lavadorF)?.total).toBe(3);
  });
```

- [ ] **Step 6: Update the `historialChequeos` test's setup (currently lines 436-446, inside its `beforeAll`)**

Replace:

```typescript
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
```

With:

```typescript
    chequeoHistId = await iniciarChequeo(supabase, {
      vehiculoId: vehiculoHist,
      tipoServicio: "Lavado premium",
      registradoPor: registradorHist,
      lavadores: [lavadorHist1, lavadorHist2],
      encargadoId: encargadoHist,
    });

    await completarChecklistChequeo(
      supabase,
      chequeoHistId,
      registradorHist,
      puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      }))
    );
```

- [ ] **Step 7: Update `tests/integration/lavadores-roster.test.ts`**

Change the import (currently line 3):

```typescript
import { iniciarChequeo } from "@/lib/domain/chequeos";
```

Replace the second test (currently lines 82-103) — this test only checks
`chequeo_lavadores.lavador_id`, it never touches the checklist, so it needs
no `completarChecklistChequeo` call:

```typescript
  it("crear_chequeo vincula chequeo_lavadores.lavador_id a la tabla lavadores, no a auth.users", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    const { data, error } = await supabase
      .from("chequeo_lavadores")
      .select("lavador_id")
      .eq("chequeo_id", chequeoId);

    expect(error).toBeNull();
    expect(data).toEqual([{ lavador_id: lavadorId }]);
  });
```

- [ ] **Step 8: Run the full integration suite for this task's files**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/chequeo-encargado.test.ts tests/integration/reportes.test.ts tests/integration/lavadores-roster.test.ts`
Expected: all tests pass.

- [ ] **Step 9: Commit**

```bash
git add tests/integration/chequeo-encargado.test.ts tests/integration/reportes.test.ts tests/integration/lavadores-roster.test.ts
git commit -m "test: migrate chequeo-encargado, reportes, and lavadores-roster fixtures off crearChequeo"
```

---

### Task 4: `listarChequeosPendientes` and `listarUsosProductoDeChequeo`

**Files:**
- Modify: `lib/domain/registroProductos.ts`
- Create: `tests/integration/chequeos-pendientes.test.ts`

**Interfaces:**
- Produces: `ChequeoPendiente` type, `listarChequeosPendientes(supabase): Promise<ChequeoPendiente[]>`; `UsoProductoRegistrado` type, `listarUsosProductoDeChequeo(supabase, chequeoId: string): Promise<UsoProductoRegistrado[]>`.

- [ ] **Step 1: Add to `lib/domain/registroProductos.ts`**

Append at the end of the file:

```typescript
export interface ChequeoPendiente {
  id: string;
  placa: string;
  marcaModelo: string;
  tipoServicio: string;
  encargadoNombre: string;
  fechaHora: string;
}

interface FilaChequeoPendiente {
  id: string;
  tipo_servicio: string;
  fecha_hora: string;
  vehiculos: { placa: string; marca_modelo: string } | null;
  encargados: { nombre: string } | null;
}

export async function listarChequeosPendientes(supabase: SupabaseClient): Promise<ChequeoPendiente[]> {
  const { data: chequeos, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id, tipo_servicio, fecha_hora, vehiculos(placa, marca_modelo), encargados(nombre)")
    .order("fecha_hora", { ascending: false })
    .limit(100);
  if (chequeosError) throw new Error(chequeosError.message);

  const filas = (chequeos ?? []) as unknown as FilaChequeoPendiente[];
  if (filas.length === 0) return [];

  const chequeoIds = filas.map((c) => c.id);
  const { data: items, error: itemsError } = await supabase
    .from("chequeo_items")
    .select("chequeo_id")
    .in("chequeo_id", chequeoIds);
  if (itemsError) throw new Error(itemsError.message);

  const chequeoIdsConItems = new Set((items ?? []).map((i) => i.chequeo_id as string));

  return filas
    .filter((c) => !chequeoIdsConItems.has(c.id))
    .map((c) => ({
      id: c.id,
      placa: c.vehiculos?.placa ?? "—",
      marcaModelo: c.vehiculos?.marca_modelo ?? "—",
      tipoServicio: c.tipo_servicio,
      encargadoNombre: c.encargados?.nombre ?? "—",
      fechaHora: c.fecha_hora,
    }));
}

export interface UsoProductoRegistrado {
  productoNombre: string;
  unidadMedida: string;
  cantidad: number;
}

interface FilaUsoProducto {
  cantidad: number;
  productos: { nombre: string; unidad_medida: string } | null;
}

export async function listarUsosProductoDeChequeo(
  supabase: SupabaseClient,
  chequeoId: string
): Promise<UsoProductoRegistrado[]> {
  const { data, error } = await supabase
    .from("uso_productos")
    .select("cantidad, productos(nombre, unidad_medida)")
    .eq("chequeo_id", chequeoId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const filas = (data ?? []) as unknown as FilaUsoProducto[];
  return filas.map((f) => ({
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    cantidad: f.cantidad,
  }));
}
```

- [ ] **Step 2: Write the integration test**

```typescript
// tests/integration/chequeos-pendientes.test.ts
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import {
  listarChequeosPendientes,
  listarUsosProductoDeChequeo,
} from "@/lib/domain/registroProductos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let lavadorId: string;
let encargadoId: string;
let productoId: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `CP${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `pendientes-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: lavador } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador CP ${Date.now()}` })
    .select()
    .single();
  lavadorId = lavador!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado CP ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto CP ${Date.now()}`, unidad_medida: "ml", stock_actual: 1000, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

afterAll(async () => {
  for (const chequeoId of createdChequeoIds) {
    await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoId);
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
  if (productoId) await supabase.from("productos").delete().eq("id", productoId);
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (lavadorId) await supabase.from("lavadores").delete().eq("id", lavadorId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
  if (usuarioId) await supabase.auth.admin.deleteUser(usuarioId);
});

describe("listarChequeosPendientes", () => {
  it("includes a chequeo with zero checklist items and excludes one with a completed checklist", async () => {
    const pendienteId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(pendienteId);

    const completoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(completoId);
    await completarChecklistChequeo(
      supabase,
      completoId,
      usuarioId,
      puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      }))
    );

    const pendientes = await listarChequeosPendientes(supabase);

    expect(pendientes.some((p) => p.id === pendienteId)).toBe(true);
    expect(pendientes.some((p) => p.id === completoId)).toBe(false);
  });
});

describe("listarUsosProductoDeChequeo", () => {
  it("returns each registered product usage row for the chequeo", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await registrarUsoProducto(supabase, chequeoId, productoId, 5);
    await registrarUsoProducto(supabase, chequeoId, productoId, 3);

    const usos = await listarUsosProductoDeChequeo(supabase, chequeoId);

    expect(usos).toHaveLength(2);
    expect(usos[0].cantidad).toBe(5);
    expect(usos[1].cantidad).toBe(3);
    expect(usos[0].unidadMedida).toBe("ml");
  });

  it("returns an empty array when nothing has been registered", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    const usos = await listarUsosProductoDeChequeo(supabase, chequeoId);
    expect(usos).toEqual([]);
  });
});
```

- [ ] **Step 3: Run the test**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/integration/chequeos-pendientes.test.ts`
Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add lib/domain/registroProductos.ts tests/integration/chequeos-pendientes.test.ts
git commit -m "feat: add listarChequeosPendientes and listarUsosProductoDeChequeo"
```

---

### Task 5: Simplify `ChecklistForm` (drop `notasPertenencias`)

**Files:**
- Modify: `components/ChecklistForm.tsx`
- Modify: `tests/unit/checklist-form.test.tsx`

**Interfaces:**
- Produces: `ChecklistForm`'s `onSubmit` prop narrows from `(items: ChequeoItemInput[], notasPertenencias?: string) => void` to `(items: ChequeoItemInput[]) => void`.

- [ ] **Step 1: Rewrite `components/ChecklistForm.tsx`**

```typescript
"use client";

import { useState } from "react";
import type { ChequeoItemInput, PuntoChecklist, ResultadoChecklist } from "@/lib/domain/types";

interface ChecklistFormProps {
  puntos: PuntoChecklist[];
  onSubmit: (items: ChequeoItemInput[]) => void;
  disabled?: boolean;
}

export function ChecklistForm({ puntos, onSubmit, disabled = false }: ChecklistFormProps) {
  const [resultados, setResultados] = useState<Record<string, ResultadoChecklist>>(
    Object.fromEntries(puntos.map((p) => [p.id, "excelente" as const]))
  );
  const [descripcionesFalla, setDescripcionesFalla] = useState<Record<string, string>>({});

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const items: ChequeoItemInput[] = puntos.map((p) => ({
      puntoChecklistId: p.id,
      resultado: resultados[p.id],
      descripcionFalla: descripcionesFalla[p.id] || undefined,
    }));
    onSubmit(items);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {puntos.map((punto) => (
        <fieldset key={punto.id} className="rounded border p-3">
          <legend className="font-medium">{punto.nombre}</legend>
          <div className="flex flex-wrap items-start gap-x-4">
            <label className="mr-4">
              <input
                type="radio"
                name={`resultado-${punto.id}`}
                checked={resultados[punto.id] === "excelente"}
                onChange={() => setResultados({ ...resultados, [punto.id]: "excelente" })}
              />
              {` Excelente ${punto.nombre}`}
            </label>
            <label>
              <input
                type="radio"
                name={`resultado-${punto.id}`}
                checked={resultados[punto.id] === "corregir"}
                onChange={() => setResultados({ ...resultados, [punto.id]: "corregir" })}
              />
              {` Corregir ${punto.nombre}`}
            </label>
          </div>
          {resultados[punto.id] === "corregir" && (
            <div>
              <label htmlFor={`descripcion-falla-${punto.id}`}>{`Descripción de la falla ${punto.nombre}`}</label>
              <textarea
                id={`descripcion-falla-${punto.id}`}
                required
                value={descripcionesFalla[punto.id] ?? ""}
                onChange={(e) =>
                  setDescripcionesFalla({ ...descripcionesFalla, [punto.id]: e.target.value })
                }
                className="mt-1 w-full rounded border p-1"
              />
            </div>
          )}
        </fieldset>
      ))}
      <button
        type="submit"
        disabled={disabled}
        className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark"
      >
        Guardar chequeo
      </button>
    </form>
  );
}
```

- [ ] **Step 2: Rewrite `tests/unit/checklist-form.test.tsx`**

```typescript
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChecklistForm } from "@/components/ChecklistForm";

const puntos = [
  { id: "p1", nombre: "Retrovisores", orden: 1, activo: true },
  { id: "p2", nombre: "Vidrios", orden: 2, activo: true },
];

describe("ChecklistForm", () => {
  it("defaults every point to excelente and lets the user mark corregir with a required falla description", () => {
    const onSubmit = vi.fn();
    render(<ChecklistForm puntos={puntos} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByLabelText(/corregir.*vidrios/i));
    fireEvent.change(screen.getByLabelText(/descripción de la falla.*vidrios/i), {
      target: { value: "Vidrio trasero rayado" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar chequeo/i }));

    expect(onSubmit).toHaveBeenCalledWith([
      {
        puntoChecklistId: "p1",
        resultado: "excelente",
        descripcionFalla: undefined,
      },
      {
        puntoChecklistId: "p2",
        resultado: "corregir",
        descripcionFalla: "Vidrio trasero rayado",
      },
    ]);
  });

  it("no muestra ningún campo de pertenencias — eso vive en la pantalla de iniciar chequeo", () => {
    const onSubmit = vi.fn();
    render(<ChecklistForm puntos={puntos} onSubmit={onSubmit} />);

    expect(screen.queryAllByLabelText(/pertenencias/i)).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run the test**

Run: `npx dotenv -e .env.test.local -- npx vitest run tests/unit/checklist-form.test.tsx`
Expected: both tests pass.

- [ ] **Step 4: Commit**

```bash
git add components/ChecklistForm.tsx tests/unit/checklist-form.test.tsx
git commit -m "refactor: drop notasPertenencias from ChecklistForm"
```

---

### Task 6: Rewrite `app/chequeos/new/page.tsx` — "Iniciar chequeo"

**Files:**
- Modify: `app/chequeos/new/page.tsx`

**Interfaces:**
- Consumes: `iniciarChequeo` (Task 2), `VehiculoPicker`, `TipoServicioPicker`, `EncargadoPicker`, `LavadoresPicker`, `BackLink`, `useCurrentUser`, `useDraft`, `useSubmitOnce` (all pre-existing, unchanged contracts).

This page no longer imports or renders `ChecklistForm`, and no longer fetches `puntos_checklist`.

- [ ] **Step 1: Rewrite the file**

```typescript
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { iniciarChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { EncargadoPicker } from "@/components/EncargadoPicker";
import { TipoServicioPicker } from "@/components/TipoServicioPicker";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";
import { BackLink } from "@/components/BackLink";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", {
    tipoServicio: "",
    notasPertenencias: "",
  });
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [encargadoId, setEncargadoId] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function iniciar() {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await iniciarChequeo(supabase, {
        vehiculoId,
        tipoServicio: draft.tipoServicio,
        registradoPor: user.id,
        lavadores,
        encargadoId,
        notasPertenencias: draft.notasPertenencias || undefined,
      });
      clearDraft();
      router.push("/chequeos/pendientes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: iniciarOnce } = useSubmitOnce(iniciar);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    iniciarOnce();
  }

  const puedeIniciar = Boolean(
    vehiculoId && draft.tipoServicio && encargadoId && lavadores.length > 0
  );

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
        <TipoServicioPicker
          value={draft.tipoServicio}
          onChange={(nombre) => setDraft({ ...draft, tipoServicio: nombre })}
        />
        <EncargadoPicker value={encargadoId} onChange={setEncargadoId} />
        <LavadoresPicker value={lavadores} onChange={setLavadores} />
        <div>
          <label htmlFor="notas-pertenencias">Pertenencias encontradas</label>
          <textarea
            id="notas-pertenencias"
            value={draft.notasPertenencias}
            onChange={(e) => setDraft({ ...draft, notasPertenencias: e.target.value })}
            className="mt-1 w-full rounded border p-1"
          />
        </div>
        {error && <p className="text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={!puedeIniciar || submitting}
          className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark disabled:opacity-50"
        >
          Iniciar chequeo
        </button>
      </form>
    </main>
  );
}
```

- [ ] **Step 2: Manual check (no automated test for this page — none existed before this change either)**

Start the dev server (`npm run dev` or the project's existing preview flow), log in, go to `/chequeos/new`, fill vehículo/tipo/encargado/lavadores, submit, and confirm it redirects to `/chequeos/pendientes` (this page is built in Task 7 — if Task 7 isn't done yet, expect a 404 here and continue; re-check after Task 7).

- [ ] **Step 3: Run the full test suite to confirm nothing else broke**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass (no test file references this page directly).

- [ ] **Step 4: Commit**

```bash
git add app/chequeos/new/page.tsx
git commit -m "feat: chequeos/new only iniciar_chequeo now, checklist moved out"
```

---

### Task 7: New pages — `/chequeos/pendientes` and `/chequeos/pendientes/[chequeoId]`

**Files:**
- Create: `app/chequeos/pendientes/page.tsx`
- Create: `app/chequeos/pendientes/[chequeoId]/page.tsx`

**Interfaces:**
- Consumes: `listarChequeosPendientes` (Task 4), `completarChecklistChequeo` (Task 2), `ChecklistForm` (Task 5), `BackLink`, `useCurrentUser`, `useSubmitOnce`, `listarActivos` (from `@/lib/domain/catalogos`, pre-existing).

- [ ] **Step 1: Create `app/chequeos/pendientes/page.tsx`**

```typescript
import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listarChequeosPendientes } from "@/lib/domain/registroProductos";
import { BackLink } from "@/components/BackLink";

export default async function ChequeosPendientesPage() {
  const supabase = await createServerSupabaseClient();

  let chequeos: Awaited<ReturnType<typeof listarChequeosPendientes>>;
  try {
    chequeos = await listarChequeosPendientes(supabase);
  } catch {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <BackLink />
        <h1 className="text-xl font-semibold">Chequeos pendientes</h1>
        <p className="text-red-600">
          No se pudieron cargar los chequeos pendientes. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Chequeos pendientes</h1>
      <p className="text-sm text-gray-600">Chequeos iniciados a los que aún les falta el checklist.</p>
      {chequeos.length === 0 ? (
        <p>No hay chequeos pendientes.</p>
      ) : (
        <ul className="divide-y">
          {chequeos.map((c) => (
            <li key={c.id} className="py-2">
              <Link href={`/chequeos/pendientes/${c.id}`} className="text-brand underline">
                {c.placa} — {c.tipoServicio} — {c.encargadoNombre} —{" "}
                {new Date(c.fechaHora).toLocaleString("es-VE", { timeZone: "America/Caracas" })}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
```

- [ ] **Step 2: Create `app/chequeos/pendientes/[chequeoId]/page.tsx`**

```typescript
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { completarChecklistChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { ChecklistForm } from "@/components/ChecklistForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { BackLink } from "@/components/BackLink";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

interface ChequeoResumen {
  placa: string;
  tipoServicio: string;
}

export default function CompletarChecklistPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const { chequeoId } = useParams<{ chequeoId: string }>();
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [chequeo, setChequeo] = useState<ChequeoResumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden")
      .then(setPuntos)
      .catch(() => setError("No se pudieron cargar los puntos del checklist"));

    async function cargarChequeo() {
      try {
        const { data, error: chequeoError } = await supabase
          .from("chequeos")
          .select("tipo_servicio, vehiculos(placa)")
          .eq("id", chequeoId)
          .single();
        if (chequeoError || !data) {
          setError("No se pudo cargar el chequeo");
          return;
        }
        const fila = data as unknown as {
          tipo_servicio: string;
          vehiculos: { placa: string } | null;
        };
        setChequeo({
          placa: fila.vehiculos?.placa ?? "—",
          tipoServicio: fila.tipo_servicio,
        });
      } catch {
        setError("No se pudo cargar el chequeo");
      }
    }
    cargarChequeo();
  }, [chequeoId]);

  async function handleSubmit(items: ChequeoItemInput[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await completarChecklistChequeo(supabase, chequeoId, user.id, items);
      router.push("/reportes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Completar checklist</h1>
      <p className="text-sm text-gray-600">
        {chequeo ? `${chequeo.placa} — ${chequeo.tipoServicio}` : "Cargando chequeo..."}
      </p>
      {error && <p className="text-red-600">{error}</p>}
      <ChecklistForm puntos={puntos} onSubmit={submitOnce} disabled={submitting} />
    </main>
  );
}
```

- [ ] **Step 3: Type check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds; the route table includes `/chequeos/pendientes` and `/chequeos/pendientes/[chequeoId]`.

- [ ] **Step 4: Manual check**

With the dev server running: go to `/chequeos/new`, submit a chequeo, confirm you land on `/chequeos/pendientes` and see it listed; click into it, complete the 14-point checklist, confirm it redirects to `/reportes` and the chequeo no longer appears in `/chequeos/pendientes`.

- [ ] **Step 5: Commit**

```bash
git add app/chequeos/pendientes/
git commit -m "feat: add chequeos pendientes list and complete-checklist page"
```

---

### Task 8: Home page link + "productos ya registrados" on the product-registration page

**Files:**
- Modify: `app/page.tsx`
- Modify: `app/productos/registrar/[chequeoId]/page.tsx`

**Interfaces:**
- Consumes: `listarUsosProductoDeChequeo` (Task 4).

- [ ] **Step 1: Add the home page link**

In `app/page.tsx`, the `OPERACION` array currently reads:

```typescript
const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
  { href: "/reportes", titulo: "Reportes" },
  { href: "/mantenimientos", titulo: "Historial de mantenimientos" },
  { href: "/mantenimientos/new", titulo: "Registrar mantenimiento" },
];
```

Change it to:

```typescript
const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/chequeos/pendientes", titulo: "Chequeos pendientes" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
  { href: "/reportes", titulo: "Reportes" },
  { href: "/mantenimientos", titulo: "Historial de mantenimientos" },
  { href: "/mantenimientos/new", titulo: "Registrar mantenimiento" },
];
```

- [ ] **Step 2: Add "productos ya registrados" to `app/productos/registrar/[chequeoId]/page.tsx`**

Add to the imports:

```typescript
import { listarUsosProductoDeChequeo } from "@/lib/domain/registroProductos";
import type { UsoProductoRegistrado } from "@/lib/domain/registroProductos";
```

Add state, alongside the existing `chequeo`/`error` state:

```typescript
  const [usosExistentes, setUsosExistentes] = useState<UsoProductoRegistrado[]>([]);
```

In the existing `useEffect`, alongside the `listarActivos<Producto>(...)` call and `cargarChequeo()` call, add:

```typescript
    listarUsosProductoDeChequeo(supabase, chequeoId)
      .then(setUsosExistentes)
      .catch(() => setError("No se pudieron cargar los productos ya registrados"));
```

After a successful submit, the page currently does `router.push("/productos/registrar")` — leave that as-is (returning to the list is still correct; a cashier who wants to add even more just clicks back into the same chequeo again).

In the JSX, add a section between the `<p>` showing the chequeo summary and the `{error && ...}` line:

```typescript
      {usosExistentes.length > 0 && (
        <div className="rounded border p-3">
          <p className="mb-2 font-medium">Productos ya registrados</p>
          <ul className="divide-y">
            {usosExistentes.map((u, i) => (
              <li key={i} className="py-1 text-sm">
                {u.productoNombre} — {u.cantidad} {u.unidadMedida}
              </li>
            ))}
          </ul>
        </div>
      )}
```

- [ ] **Step 3: Type check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 4: Manual check**

Register a product against a chequeo, navigate back to `/productos/registrar`, click the same chequeo again, confirm "Productos ya registrados" shows the entry you just added, then add one more and confirm both now appear after resubmitting.

- [ ] **Step 5: Run the full test suite one final time**

Run: `npx dotenv -e .env.test.local -- npm test`
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add app/page.tsx "app/productos/registrar/[chequeoId]/page.tsx"
git commit -m "feat: link chequeos pendientes from home, show existing product usage"
```
