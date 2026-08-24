# Control de Fallas — Área de Lavado Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a cloud-connected, multi-user web app (PWA) that replaces the
paper checklist for the car-wash area: vehicle wash checklists, failure
(`falla`) reporting with photos, product inventory usage, equipment
maintenance history, and reporting (including a per-washer failure ranking).

**Architecture:** Next.js (App Router, TypeScript) frontend deployed to
Vercel, installable as a PWA. Supabase (Postgres + Auth + Storage) is the
sole backend: schema lives in SQL migrations, atomic multi-row operations
(creating a chequeo, decrementing stock) are Postgres RPC functions called
from a thin TypeScript domain layer, and UI components call that domain
layer — never Supabase directly.

**Tech Stack:** Next.js 14 (App Router) + TypeScript, Tailwind CSS,
`@supabase/supabase-js` + `@supabase/ssr`, Supabase CLI for local dev/migrations,
Vitest + `@testing-library/react` for tests, `xlsx` (SheetJS) and `jspdf` +
`jspdf-autotable` for export, deployed via Vercel.

**Spec:** `docs/superpowers/specs/2026-08-17-control-lavado-design.md`

## Global Constraints

- Single location only — no multi-tenant/branch fields anywhere (spec §2).
- All authenticated users have identical permissions — no role checks in
  code or RLS policies (spec §2, §4 `usuarios`).
- No offline mode: no local write queue, no background sync (spec §2).
  Local drafts are only for not losing in-progress form input on session
  expiry (spec §6), not for offline writes.
- "Tiempo real" = every read reflects the latest committed data; no
  WebSocket/live-push requirement (spec §2).
- Checklist catalog (`puntos_checklist`) ships seeded with exactly these 14
  items in this order: Retrovisores, Vidrios, Tapicería, Alfombras, Orillas
  puertas, Maletera, Exterior vehículo, Guardafangos, Rines, Cauchos, Motor,
  Transmisión, Chasis, Cajón o Platabanda (spec §4).
- A `chequeo_item` marked `corregir` always requires a `fallas.descripcion`
  — enforced in the domain layer, not just the UI (spec §6). Concretely:
  `crear_chequeo` (Task 2) creates the linked `fallas` row atomically for
  every `corregir` item in the same transaction as the `chequeo_items`
  insert, and raises if the description is missing; `crearChequeoSchema`
  (Task 5) mirrors that requirement client-side via `superRefine`. This is
  a preflight ruling — the original plan text stated this requirement but
  never wired it into Tasks 2/5/7/8; see the SDD ledger for the full
  rationale. Photo attachment for these auto-created fallas is out of
  scope for this pass (only the description is spec-mandatory); it can be
  added later by reusing `uploadFallaFoto` (Task 9).
- Stock decrement on product use must be atomic under concurrent writes
  (spec §6) — implemented as a single Postgres function, not two round
  trips from the client.
- Ranking de fallas por lavador: a falla counts individually for every
  lavador on that chequeo, not once per chequeo (spec §5).

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`,
  `tailwind.config.ts`, `postcss.config.js`, `vitest.config.ts`,
  `vitest.setup.ts`
- Create: `app/layout.tsx`, `app/page.tsx`, `app/globals.css`
- Test: `tests/unit/smoke.test.ts`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: a running Next.js app (`npm run dev`) and a working test runner
  (`npm test`) that every later task builds on.

- [ ] **Step 1: Scaffold the Next.js app**

```bash
cd /home/claude/control-lavado
npx create-next-app@latest . --typescript --tailwind --app --eslint --src-dir=false --import-alias "@/*" --use-npm --no-turbopack
```

When prompted, accept defaults (App Router, no `src/` dir, `@/*` alias).

- [ ] **Step 2: Install test tooling**

```bash
npm install --save-dev vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom
```

- [ ] **Step 3: Configure Vitest**

Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["tests/unit/**/*.test.{ts,tsx}", "tests/integration/**/*.test.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
```

Create `vitest.setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
```

Add to `package.json` scripts:

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

- [ ] **Step 4: Write the failing smoke test**

Create `tests/unit/smoke.test.ts`:

```ts
import { describe, it, expect } from "vitest";

describe("project scaffolding", () => {
  it("runs a basic assertion", () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 5: Run the test suite**

Run: `npm test`
Expected: PASS (1 test) — confirms Vitest, TypeScript and the alias config
work end to end.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app with Tailwind and Vitest"
```

---

## Task 2: Database Schema and Local Supabase

**Files:**
- Create: `supabase/config.toml` (generated by CLI)
- Create: `supabase/migrations/0001_init_schema.sql`
- Create: `supabase/migrations/0002_seed_checklist.sql`
- Create: `supabase/migrations/0003_functions.sql`
- Test: `tests/integration/schema.test.ts`
- Create: `.env.test.local` (gitignored — local Supabase test credentials)

**Interfaces:**
- Consumes: nothing.
- Produces: the full Postgres schema described in spec §4, plus two RPC
  functions later tasks call by name:
  - `crear_chequeo(p_vehiculo_id uuid, p_tipo_servicio text, p_registrado_por uuid, p_lavadores uuid[], p_items jsonb) returns uuid`
  - `registrar_uso_producto(p_chequeo_id uuid, p_producto_id uuid, p_cantidad numeric) returns void`

- [ ] **Step 1: Install and initialize the Supabase CLI**

```bash
npm install --save-dev supabase dotenv-cli
npx supabase init
```

(`dotenv-cli` is required by the `npx dotenv -e .env.test.local -- ...` test
commands used later in this task and in every integration-test task after
it.)

- [ ] **Step 2: Start the local Supabase stack**

```bash
npx supabase start
```

Note the printed `API URL`, `anon key`, and `service_role key` — put them in
`.env.test.local` (Step 6) and add `.env.test.local` to `.gitignore`.

- [ ] **Step 3: Write the schema migration**

Create `supabase/migrations/0001_init_schema.sql`:

```sql
create extension if not exists "pgcrypto";

create table vehiculos (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,
  marca_modelo text not null,
  tipo text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table puntos_checklist (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  orden int not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table productos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  unidad_medida text not null,
  stock_actual numeric not null default 0,
  stock_minimo numeric not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table equipos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  descripcion text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table chequeos (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references vehiculos(id),
  tipo_servicio text not null,
  fecha_hora timestamptz not null default now(),
  registrado_por uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table chequeo_lavadores (
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  usuario_id uuid not null references auth.users(id),
  primary key (chequeo_id, usuario_id)
);

create type resultado_checklist as enum ('excelente', 'corregir');

create table chequeo_items (
  id uuid primary key default gen_random_uuid(),
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  punto_checklist_id uuid not null references puntos_checklist(id),
  resultado resultado_checklist not null,
  nota_pertenencias text
);

create type estado_falla as enum ('abierta', 'resuelta');

create table fallas (
  id uuid primary key default gen_random_uuid(),
  chequeo_item_id uuid references chequeo_items(id),
  vehiculo_id uuid references vehiculos(id),
  equipo_id uuid references equipos(id),
  producto_id uuid references productos(id),
  descripcion text not null,
  fecha timestamptz not null default now(),
  reportado_por uuid not null references auth.users(id),
  estado estado_falla not null default 'abierta',
  created_at timestamptz not null default now()
);

create table falla_fotos (
  id uuid primary key default gen_random_uuid(),
  falla_id uuid not null references fallas(id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now()
);

create table uso_productos (
  id uuid primary key default gen_random_uuid(),
  chequeo_id uuid not null references chequeos(id) on delete cascade,
  producto_id uuid not null references productos(id),
  cantidad numeric not null check (cantidad > 0),
  created_at timestamptz not null default now()
);

create table mantenimientos_equipo (
  id uuid primary key default gen_random_uuid(),
  equipo_id uuid not null references equipos(id),
  fecha timestamptz not null default now(),
  descripcion text not null,
  realizado_por uuid not null references auth.users(id),
  falla_id uuid references fallas(id),
  created_at timestamptz not null default now()
);

alter table vehiculos enable row level security;
alter table puntos_checklist enable row level security;
alter table productos enable row level security;
alter table equipos enable row level security;
alter table chequeos enable row level security;
alter table chequeo_lavadores enable row level security;
alter table chequeo_items enable row level security;
alter table fallas enable row level security;
alter table falla_fotos enable row level security;
alter table uso_productos enable row level security;
alter table mantenimientos_equipo enable row level security;

do $$
declare
  t text;
begin
  for t in select unnest(array[
    'vehiculos','puntos_checklist','productos','equipos','chequeos',
    'chequeo_lavadores','chequeo_items','fallas','falla_fotos',
    'uso_productos','mantenimientos_equipo'
  ])
  loop
    execute format(
      'create policy "authenticated_full_access" on %I for all using (auth.role() = ''authenticated'') with check (auth.role() = ''authenticated'');',
      t
    );
  end loop;
end $$;

insert into storage.buckets (id, name, public) values ('falla-fotos', 'falla-fotos', false)
on conflict (id) do nothing;

create policy "authenticated_read_falla_fotos" on storage.objects
  for select using (bucket_id = 'falla-fotos' and auth.role() = 'authenticated');
create policy "authenticated_write_falla_fotos" on storage.objects
  for insert with check (bucket_id = 'falla-fotos' and auth.role() = 'authenticated');
```

- [ ] **Step 4: Write the checklist seed migration**

Create `supabase/migrations/0002_seed_checklist.sql`:

```sql
insert into puntos_checklist (nombre, orden) values
  ('Retrovisores', 1),
  ('Vidrios', 2),
  ('Tapicería', 3),
  ('Alfombras', 4),
  ('Orillas puertas', 5),
  ('Maletera', 6),
  ('Exterior vehículo', 7),
  ('Guardafangos', 8),
  ('Rines', 9),
  ('Cauchos', 10),
  ('Motor', 11),
  ('Transmisión', 12),
  ('Chasis', 13),
  ('Cajón o Platabanda', 14);
```

- [ ] **Step 5: Write the RPC functions migration**

Create `supabase/migrations/0003_functions.sql`:

```sql
create or replace function crear_chequeo(
  p_vehiculo_id uuid,
  p_tipo_servicio text,
  p_registrado_por uuid,
  p_lavadores uuid[],
  p_items jsonb
) returns uuid
language plpgsql
security definer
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

  insert into chequeos (vehiculo_id, tipo_servicio, registrado_por)
  values (p_vehiculo_id, p_tipo_servicio, p_registrado_por)
  returning id into v_chequeo_id;

  foreach v_lavador in array p_lavadores loop
    insert into chequeo_lavadores (chequeo_id, usuario_id)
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

create or replace function registrar_uso_producto(
  p_chequeo_id uuid,
  p_producto_id uuid,
  p_cantidad numeric
) returns void
language plpgsql
security definer
as $$
begin
  if p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a cero';
  end if;

  insert into uso_productos (chequeo_id, producto_id, cantidad)
  values (p_chequeo_id, p_producto_id, p_cantidad);

  update productos
  set stock_actual = stock_actual - p_cantidad
  where id = p_producto_id;
end;
$$;
```

- [ ] **Step 6: Apply migrations locally and capture test env vars**

```bash
npx supabase db reset
```

Create `.env.test.local` (values from `npx supabase status`):

```
SUPABASE_TEST_URL=http://127.0.0.1:54321
SUPABASE_TEST_SERVICE_ROLE_KEY=<service_role key from supabase status>
```

Also create `.env.local` (same `npx supabase status` output — the `anon key`
this time) so `npm run dev` works for manual/browser verification from Task 4
onward:

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key from supabase status>
```

Add `.env.test.local` and `.env.local` to `.gitignore` if not already present.

- [ ] **Step 7: Write the failing integration test**

Create `tests/integration/schema.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

describe("initial schema", () => {
  it("seeds exactly 14 active checklist points in order", async () => {
    const { data, error } = await supabase
      .from("puntos_checklist")
      .select("nombre, orden")
      .order("orden", { ascending: true });

    expect(error).toBeNull();
    expect(data).toHaveLength(14);
    expect(data![0]).toEqual({ nombre: "Retrovisores", orden: 1 });
    expect(data![13]).toEqual({ nombre: "Cajón o Platabanda", orden: 14 });
  });
});
```

- [ ] **Step 8: Run the integration test**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/schema.test.ts`
Expected: PASS. If it fails with a connection error, confirm
`npx supabase status` shows the stack running.

- [ ] **Step 9: Commit**

```bash
git add supabase .gitignore
git commit -m "feat: add initial Postgres schema, checklist seed, and RPC functions"
```

---

## Task 3: Supabase Client Helpers and Auth Session Middleware

**Files:**
- Create: `lib/supabase/client.ts`
- Create: `lib/supabase/server.ts`
- Create: `middleware.ts`
- Test: `tests/unit/supabase-client.test.ts`

**Interfaces:**
- Consumes: `SUPABASE_TEST_URL`/`SUPABASE_TEST_SERVICE_ROLE_KEY` pattern
  from Task 2 (production equivalents: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- Produces:
  - `createBrowserSupabaseClient(): SupabaseClient` (lib/supabase/client.ts)
  - `createServerSupabaseClient(): Promise<SupabaseClient>` (lib/supabase/server.ts)
  Every later task that reads/writes data imports one of these two.

- [ ] **Step 1: Install Supabase auth helpers**

```bash
npm install @supabase/supabase-js @supabase/ssr
```

- [ ] **Step 2: Write the failing test for the browser client factory**

Create `tests/unit/supabase-client.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

import { createBrowserSupabaseClient } from "@/lib/supabase/client";

describe("createBrowserSupabaseClient", () => {
  it("builds a client without throwing when env vars are present", () => {
    expect(() => createBrowserSupabaseClient()).not.toThrow();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- tests/unit/supabase-client.test.ts`
Expected: FAIL — `Cannot find module '@/lib/supabase/client'`

- [ ] **Step 4: Implement the browser client**

Create `lib/supabase/client.ts`:

```ts
import { createBrowserClient } from "@supabase/ssr";

export function createBrowserSupabaseClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
```

- [ ] **Step 5: Implement the server client**

Create `lib/supabase/server.ts`:

```ts
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        },
      },
    }
  );
}
```

- [ ] **Step 6: Implement the session-refresh middleware**

Create `middleware.ts`:

```ts
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicPath = request.nextUrl.pathname.startsWith("/login");

  if (!user && !isPublicPath) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.json|icons).*)"],
};
```

- [ ] **Step 7: Run test to verify it passes**

Run: `npm test -- tests/unit/supabase-client.test.ts`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add lib/supabase middleware.ts package.json package-lock.json tests/unit/supabase-client.test.ts
git commit -m "feat: add Supabase client helpers and auth session middleware"
```

---

## Task 4: Login Page and Auth Context

**Files:**
- Create: `app/login/page.tsx`
- Create: `lib/auth/useCurrentUser.ts`
- Create: `components/LogoutButton.tsx`
- Test: `tests/unit/login-page.test.tsx`

**Interfaces:**
- Consumes: `createBrowserSupabaseClient` (Task 3).
- Produces: `useCurrentUser(): { user: User | null; loading: boolean }` hook
  that Task 6+ pages use to get `registrado_por` / `reportado_por` /
  `realizado_por` values without re-fetching the session themselves.

- [ ] **Step 1: Write the failing test for the login form**

Create `tests/unit/login-page.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const signInWithPassword = vi.fn().mockResolvedValue({ error: null });
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    auth: { signInWithPassword },
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import LoginPage from "@/app/login/page";

describe("LoginPage", () => {
  it("submits email and password to Supabase auth", async () => {
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), {
      target: { value: "operario@lavado.com" },
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: "clave-segura" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ingresar/i }));

    await waitFor(() =>
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: "operario@lavado.com",
        password: "clave-segura",
      })
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/login-page.test.tsx`
Expected: FAIL — `Cannot find module '@/app/login/page'`

- [ ] **Step 3: Implement the login page**

Create `app/login/page.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createBrowserSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError("Correo o contraseña incorrectos");
      return;
    }
    router.push("/");
  }

  return (
    <main className="mx-auto mt-24 max-w-sm p-4">
      <h1 className="mb-4 text-xl font-semibold">Control de Lavado</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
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
        <button type="submit" className="w-full rounded bg-blue-600 p-2 text-white">
          Ingresar
        </button>
      </form>
    </main>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/login-page.test.tsx`
Expected: PASS

- [ ] **Step 5: Implement `useCurrentUser` and `LogoutButton`**

Create `lib/auth/useCurrentUser.ts`:

```ts
"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export function useCurrentUser() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setLoading(false);
    });
  }, []);

  return { user, loading };
}
```

Create `components/LogoutButton.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <button onClick={handleLogout} className="text-sm text-gray-600 underline">
      Cerrar sesión
    </button>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add app/login lib/auth components/LogoutButton.tsx tests/unit/login-page.test.tsx
git commit -m "feat: add login page and current-user hook"
```

---

## Task 5: Domain Types and Validation Schemas

**Files:**
- Create: `lib/types/database.ts` (Supabase-generated types)
- Create: `lib/domain/types.ts`
- Create: `lib/domain/validation.ts`
- Test: `tests/unit/validation.test.ts`

**Interfaces:**
- Consumes: the schema from Task 2.
- Produces: shared types (`Vehiculo`, `Producto`, `Equipo`, `PuntoChecklist`,
  `ChequeoItemInput`, `CrearChequeoInput`, `FallaInput`) and Zod schemas
  (`vehiculoSchema`, `productoSchema`, `equipoSchema`, `fallaSchema`) every
  later domain/UI task imports instead of redefining shapes.

- [ ] **Step 1: Generate Supabase types**

```bash
npx supabase gen types typescript --local > lib/types/database.ts
```

- [ ] **Step 2: Install Zod**

```bash
npm install zod
```

- [ ] **Step 3: Write the failing validation test**

Create `tests/unit/validation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { fallaSchema } from "@/lib/domain/validation";

describe("fallaSchema", () => {
  it("rejects a falla without a description", () => {
    const result = fallaSchema.safeParse({
      descripcion: "",
      chequeoItemId: null,
      vehiculoId: "veh-1",
      equipoId: null,
      productoId: null,
    });
    expect(result.success).toBe(false);
  });

  it("accepts a falla with a description", () => {
    const result = fallaSchema.safeParse({
      descripcion: "Rayón profundo en la puerta izquierda",
      chequeoItemId: "item-1",
      vehiculoId: "veh-1",
      equipoId: null,
      productoId: null,
    });
    expect(result.success).toBe(true);
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npm test -- tests/unit/validation.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/validation'`

- [ ] **Step 5: Implement domain types**

Create `lib/domain/types.ts`:

```ts
export interface Vehiculo {
  id: string;
  placa: string;
  marcaModelo: string;
  tipo: string;
  activo: boolean;
}

export interface PuntoChecklist {
  id: string;
  nombre: string;
  orden: number;
  activo: boolean;
}

export interface Producto {
  id: string;
  nombre: string;
  unidadMedida: string;
  stockActual: number;
  stockMinimo: number;
  activo: boolean;
}

export interface Equipo {
  id: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
}

export type ResultadoChecklist = "excelente" | "corregir";

export interface ChequeoItemInput {
  puntoChecklistId: string;
  resultado: ResultadoChecklist;
  notaPertenencias?: string;
  descripcionFalla?: string;
}

export interface CrearChequeoInput {
  vehiculoId: string;
  tipoServicio: string;
  registradoPor: string;
  lavadores: string[];
  items: ChequeoItemInput[];
}

export interface FallaInput {
  descripcion: string;
  chequeoItemId: string | null;
  vehiculoId: string | null;
  equipoId: string | null;
  productoId: string | null;
}
```

- [ ] **Step 6: Implement Zod schemas**

Create `lib/domain/validation.ts`:

```ts
import { z } from "zod";

export const vehiculoSchema = z.object({
  placa: z.string().min(1, "La placa es obligatoria"),
  marcaModelo: z.string().min(1, "La marca/modelo es obligatoria"),
  tipo: z.string().min(1, "El tipo es obligatorio"),
});

export const productoSchema = z.object({
  nombre: z.string().min(1, "El nombre es obligatorio"),
  unidadMedida: z.string().min(1, "La unidad de medida es obligatoria"),
  stockActual: z.number().min(0),
  stockMinimo: z.number().min(0),
});

export const equipoSchema = z.object({
  nombre: z.string().min(1, "El nombre es obligatorio"),
  descripcion: z.string().nullable(),
});

export const fallaSchema = z.object({
  descripcion: z.string().min(1, "La descripción de la falla es obligatoria"),
  chequeoItemId: z.string().nullable(),
  vehiculoId: z.string().nullable(),
  equipoId: z.string().nullable(),
  productoId: z.string().nullable(),
});

export const crearChequeoSchema = z.object({
  vehiculoId: z.string().min(1),
  tipoServicio: z.string().min(1, "El tipo de servicio es obligatorio"),
  registradoPor: z.string().min(1),
  lavadores: z.array(z.string()).min(1, "Debe indicar al menos un lavador"),
  items: z
    .array(
      z.object({
        puntoChecklistId: z.string().min(1),
        resultado: z.enum(["excelente", "corregir"]),
        notaPertenencias: z.string().optional(),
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

- [ ] **Step 7: Run test to verify it passes**

Run: `npm test -- tests/unit/validation.test.ts`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add lib/types lib/domain/types.ts lib/domain/validation.ts tests/unit/validation.test.ts package.json package-lock.json
git commit -m "feat: add domain types and Zod validation schemas"
```

---

## Task 6: Generic Catalog Domain Layer + Vehículos/Productos/Equipos/Checklist Pages

**Files:**
- Create: `lib/domain/catalogos.ts`
- Create: `components/CatalogoManager.tsx`
- Create: `app/catalogos/vehiculos/page.tsx`
- Create: `app/catalogos/productos/page.tsx`
- Create: `app/catalogos/equipos/page.tsx`
- Create: `app/catalogos/checklist/page.tsx`
- Test: `tests/unit/catalogos.test.ts`

**Interfaces:**
- Consumes: `createBrowserSupabaseClient` (Task 3), `vehiculoSchema` /
  `productoSchema` / `equipoSchema` (Task 5).
- Produces: `listarActivos<T>(supabase, tabla, ordenarPor?)`,
  `crearItem<T>(supabase, tabla, valores)`,
  `desactivarItem(supabase, tabla, id)` — reused later by Task 13
  (mantenimientos references `equipos`) and Task 14 (reportes filters
  read from `vehiculos`/`equipos`).

- [ ] **Step 1: Write the failing test for the generic domain functions**

Create `tests/unit/catalogos.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { listarActivos, crearItem, desactivarItem } from "@/lib/domain/catalogos";

function buildSupabaseMock(finalResult: unknown) {
  const builder: Record<string, unknown> = {};
  ["select", "eq", "order", "insert", "update"].forEach((method) => {
    builder[method] = vi.fn().mockReturnValue(builder);
  });
  builder.single = vi.fn().mockResolvedValue(finalResult);
  builder.then = (resolve: (v: unknown) => void) => resolve(finalResult);
  return { from: vi.fn().mockReturnValue(builder), builder };
}

describe("catalogos domain functions", () => {
  it("listarActivos filters by activo=true and orders results", async () => {
    const { from, builder } = buildSupabaseMock({
      data: [{ id: "1", nombre: "Hidrolavadora" }],
      error: null,
    });

    const result = await listarActivos(from as any, "equipos");

    expect(from).toHaveBeenCalledWith("equipos");
    expect(builder.eq).toHaveBeenCalledWith("activo", true);
    expect(result).toEqual([{ id: "1", nombre: "Hidrolavadora" }]);
  });

  it("crearItem inserts and returns the created row", async () => {
    const { from } = buildSupabaseMock({
      data: { id: "2", nombre: "Cera" },
      error: null,
    });

    const result = await crearItem(from as any, "productos", { nombre: "Cera" });

    expect(result).toEqual({ id: "2", nombre: "Cera" });
  });

  it("desactivarItem sets activo=false and throws on error", async () => {
    const { from } = buildSupabaseMock({ data: null, error: { message: "boom" } });

    await expect(desactivarItem(from as any, "equipos", "1")).rejects.toThrow("boom");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/catalogos.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/catalogos'`

- [ ] **Step 3: Implement the generic catalog domain functions**

Create `lib/domain/catalogos.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

export async function listarActivos<T>(
  supabaseFrom: SupabaseClient["from"],
  tabla: string,
  ordenarPor: string = "created_at"
): Promise<T[]> {
  const { data, error } = await (supabaseFrom as any)(tabla)
    .select("*")
    .eq("activo", true)
    .order(ordenarPor, { ascending: true });
  if (error) throw new Error(error.message);
  return data as T[];
}

export async function crearItem<T extends Record<string, unknown>>(
  supabaseFrom: SupabaseClient["from"],
  tabla: string,
  valores: T
): Promise<T> {
  const { data, error } = await (supabaseFrom as any)(tabla)
    .insert(valores)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as T;
}

export async function desactivarItem(
  supabaseFrom: SupabaseClient["from"],
  tabla: string,
  id: string
): Promise<void> {
  const { error } = await (supabaseFrom as any)(tabla)
    .update({ activo: false })
    .eq("id", id);
  if (error) throw new Error(error.message);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/catalogos.test.ts`
Expected: PASS

- [ ] **Step 5: Implement the shared `CatalogoManager` component**

Create `components/CatalogoManager.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem, desactivarItem } from "@/lib/domain/catalogos";

interface CampoTexto {
  nombre: string;
  etiqueta: string;
  tipo?: "text" | "number";
}

interface CatalogoManagerProps<T extends { id: string }> {
  tabla: string;
  titulo: string;
  campos: CampoTexto[];
  ordenarPor?: string;
  renderFila: (item: T) => string;
}

export function CatalogoManager<T extends { id: string }>({
  tabla,
  titulo,
  campos,
  ordenarPor,
  renderFila,
}: CatalogoManagerProps<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const supabase = createBrowserSupabaseClient();

  async function cargar() {
    const data = await listarActivos<T>(supabase.from.bind(supabase), tabla, ordenarPor);
    setItems(data);
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const valores: Record<string, unknown> = { activo: true };
      for (const campo of campos) {
        valores[campo.nombre] =
          campo.tipo === "number" ? Number(form[campo.nombre] ?? 0) : form[campo.nombre] ?? "";
      }
      await crearItem(supabase.from.bind(supabase), tabla, valores);
      setForm({});
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDesactivar(id: string) {
    await desactivarItem(supabase.from.bind(supabase), tabla, id);
    await cargar();
  }

  return (
    <section className="mx-auto max-w-2xl p-4">
      <h1 className="mb-4 text-lg font-semibold">{titulo}</h1>
      <form onSubmit={handleSubmit} className="mb-6 space-y-2">
        {campos.map((campo) => (
          <div key={campo.nombre}>
            <label htmlFor={campo.nombre}>{campo.etiqueta}</label>
            <input
              id={campo.nombre}
              type={campo.tipo === "number" ? "number" : "text"}
              value={form[campo.nombre] ?? ""}
              onChange={(e) => setForm({ ...form, [campo.nombre]: e.target.value })}
              className="mt-1 w-full rounded border p-2"
            />
          </div>
        ))}
        {error && <p className="text-red-600">{error}</p>}
        <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-white">
          Agregar
        </button>
      </form>
      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between py-2">
            <span>{renderFila(item)}</span>
            <button onClick={() => handleDesactivar(item.id)} className="text-sm text-red-600">
              Desactivar
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
```

- [ ] **Step 6: Wire the four catalog pages**

Create `app/catalogos/vehiculos/page.tsx`:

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
      ]}
      renderFila={(v) => `${v.placa} — ${v.marcaModelo}`}
    />
  );
}
```

Create `app/catalogos/productos/page.tsx`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Producto } from "@/lib/domain/types";

export default function ProductosPage() {
  return (
    <CatalogoManager<Producto>
      tabla="productos"
      titulo="Productos"
      ordenarPor="nombre"
      campos={[
        { nombre: "nombre", etiqueta: "Nombre" },
        { nombre: "unidad_medida", etiqueta: "Unidad de medida" },
        { nombre: "stock_actual", etiqueta: "Stock actual", tipo: "number" },
        { nombre: "stock_minimo", etiqueta: "Stock mínimo", tipo: "number" },
      ]}
      renderFila={(p) => `${p.nombre} — stock: ${p.stockActual} ${p.unidadMedida}`}
    />
  );
}
```

Create `app/catalogos/equipos/page.tsx`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Equipo } from "@/lib/domain/types";

export default function EquiposPage() {
  return (
    <CatalogoManager<Equipo>
      tabla="equipos"
      titulo="Equipos de trabajo"
      ordenarPor="nombre"
      campos={[
        { nombre: "nombre", etiqueta: "Nombre" },
        { nombre: "descripcion", etiqueta: "Descripción" },
      ]}
      renderFila={(e) => e.nombre}
    />
  );
}
```

Create `app/catalogos/checklist/page.tsx`:

```tsx
"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { PuntoChecklist } from "@/lib/domain/types";

export default function ChecklistPage() {
  return (
    <CatalogoManager<PuntoChecklist>
      tabla="puntos_checklist"
      titulo="Puntos del checklist"
      ordenarPor="orden"
      campos={[
        { nombre: "nombre", etiqueta: "Nombre del punto" },
        { nombre: "orden", etiqueta: "Orden", tipo: "number" },
      ]}
      renderFila={(p) => `${p.orden}. ${p.nombre}`}
    />
  );
}
```

- [ ] **Step 7: Commit**

```bash
git add lib/domain/catalogos.ts components/CatalogoManager.tsx app/catalogos tests/unit/catalogos.test.ts
git commit -m "feat: add generic catalog domain layer and four catalog pages"
```

---

## Task 7: Domain — Crear Chequeo

**Files:**
- Create: `lib/domain/chequeos.ts`
- Test: `tests/integration/chequeos.test.ts`

**Interfaces:**
- Consumes: `crear_chequeo` RPC (Task 2), `CrearChequeoInput` type and
  `crearChequeoSchema` (Task 5).
- Produces: `crearChequeo(supabase, input: CrearChequeoInput): Promise<string>`
  (returns the new `chequeo.id`) — used by Task 8 (UI) and Task 9 (falla
  generation reads `chequeo_item` ids it returns indirectly via query).

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/chequeos.test.ts`:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearChequeo } from "@/lib/domain/chequeos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let puntoIds: string[];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: "AB123CD", marca_modelo: "Toyota Hilux", tipo: "camioneta" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `lavador-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

describe("crearChequeo", () => {
  it("creates a chequeo with its lavadores and 14 checklist items", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [usuarioId],
      items: puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      })),
    });

    expect(chequeoId).toBeTruthy();

    const { data: items } = await supabase
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    expect(items).toHaveLength(14);

    const { data: lavadores } = await supabase
      .from("chequeo_lavadores")
      .select("usuario_id")
      .eq("chequeo_id", chequeoId);
    expect(lavadores).toEqual([{ usuario_id: usuarioId }]);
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

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/chequeos.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/chequeos'`

- [ ] **Step 3: Implement `crearChequeo`**

Create `lib/domain/chequeos.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { crearChequeoSchema } from "@/lib/domain/validation";
import type { CrearChequeoInput } from "@/lib/domain/types";

export async function crearChequeo(
  supabase: SupabaseClient,
  input: CrearChequeoInput
): Promise<string> {
  const parsed = crearChequeoSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de chequeo inválidos");
  }

  const { data, error } = await supabase.rpc("crear_chequeo", {
    p_vehiculo_id: input.vehiculoId,
    p_tipo_servicio: input.tipoServicio,
    p_registrado_por: input.registradoPor,
    p_lavadores: input.lavadores,
    p_items: input.items.map((item) => ({
      punto_checklist_id: item.puntoChecklistId,
      resultado: item.resultado,
      nota_pertenencias: item.notaPertenencias ?? null,
      descripcion_falla: item.descripcionFalla ?? null,
    })),
  });

  if (error) throw new Error(error.message);
  return data as string;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/chequeos.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add lib/domain/chequeos.ts tests/integration/chequeos.test.ts
git commit -m "feat: add crearChequeo domain function"
```

---

## Task 8: UI — Flujo de Nuevo Chequeo

**Files:**
- Create: `components/ChecklistForm.tsx`
- Create: `components/VehiculoPicker.tsx`
- Create: `components/LavadoresPicker.tsx`
- Create: `app/chequeos/new/page.tsx`
- Test: `tests/unit/checklist-form.test.tsx`

**Interfaces:**
- Consumes: `crearChequeo` (Task 7), `listarActivos` (Task 6),
  `useCurrentUser` (Task 4), `Vehiculo`/`PuntoChecklist` types (Task 5).
- Produces: `ChecklistForm` emits `onSubmit(items: ChequeoItemInput[])` —
  consumed directly by Task 9's falla-capture step, which wraps this same
  component.

- [ ] **Step 1: Write the failing test for `ChecklistForm`**

Create `tests/unit/checklist-form.test.tsx`:

```tsx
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
        notaPertenencias: undefined,
        descripcionFalla: undefined,
      },
      {
        puntoChecklistId: "p2",
        resultado: "corregir",
        notaPertenencias: undefined,
        descripcionFalla: "Vidrio trasero rayado",
      },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/checklist-form.test.tsx`
Expected: FAIL — `Cannot find module '@/components/ChecklistForm'`

- [ ] **Step 3: Implement `ChecklistForm`**

Create `components/ChecklistForm.tsx`:

```tsx
"use client";

import { useState } from "react";
import type { ChequeoItemInput, PuntoChecklist, ResultadoChecklist } from "@/lib/domain/types";

interface ChecklistFormProps {
  puntos: PuntoChecklist[];
  onSubmit: (items: ChequeoItemInput[]) => void;
}

export function ChecklistForm({ puntos, onSubmit }: ChecklistFormProps) {
  const [resultados, setResultados] = useState<Record<string, ResultadoChecklist>>(
    Object.fromEntries(puntos.map((p) => [p.id, "excelente" as const]))
  );
  const [pertenencias, setPertenencias] = useState<Record<string, string>>({});
  const [descripcionesFalla, setDescripcionesFalla] = useState<Record<string, string>>({});

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const items: ChequeoItemInput[] = puntos.map((p) => ({
      puntoChecklistId: p.id,
      resultado: resultados[p.id],
      notaPertenencias: pertenencias[p.id] || undefined,
      descripcionFalla: descripcionesFalla[p.id] || undefined,
    }));
    onSubmit(items);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {puntos.map((punto) => (
        <fieldset key={punto.id} className="rounded border p-3">
          <legend className="font-medium">{punto.nombre}</legend>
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
          <div>
            <label htmlFor={`pertenencias-${punto.id}`}>Pertenencias encontradas</label>
            <input
              id={`pertenencias-${punto.id}`}
              type="text"
              value={pertenencias[punto.id] ?? ""}
              onChange={(e) => setPertenencias({ ...pertenencias, [punto.id]: e.target.value })}
              className="mt-1 w-full rounded border p-1"
            />
          </div>
        </fieldset>
      ))}
      <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-white">
        Guardar chequeo
      </button>
    </form>
  );
}
```

The radio labels intentionally include the visible checklist point name
(`Excelente Retrovisores` / `Corregir Retrovisores`) so
`getByLabelText(/corregir.*vidrios/i)` resolves to a single unambiguous
element even with 14 repeated "Corregir" labels on the page. Same reasoning
for the falla-description textarea label (`Descripción de la falla
Vidrios`) — it's per-point and only rendered once that point is marked
`corregir`, so it stays unambiguous with `getByLabelText(/descripción de la
falla.*vidrios/i)`.

The falla description collected here becomes `fallas.descripcion` — `crear_chequeo`
(Task 2) creates the linked `fallas` row itself, atomically, for every item
marked `corregir`; `ChecklistForm` does not call `crearFalla` (Task 9)
directly.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/checklist-form.test.tsx`
Expected: PASS

- [ ] **Step 5: Implement `VehiculoPicker` and `LavadoresPicker`**

Create `components/VehiculoPicker.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import type { Vehiculo } from "@/lib/domain/types";

interface VehiculoPickerProps {
  value: string;
  onChange: (vehiculoId: string) => void;
}

export function VehiculoPicker({ value, onChange }: VehiculoPickerProps) {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Vehiculo>(supabase.from.bind(supabase), "vehiculos", "placa").then(
      setVehiculos
    );
  }, []);

  return (
    <div>
      <label htmlFor="vehiculo">Vehículo</label>
      <select
        id="vehiculo"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded border p-2"
      >
        <option value="">Seleccione un vehículo</option>
        {vehiculos.map((v) => (
          <option key={v.id} value={v.id}>
            {v.placa} — {v.marcaModelo}
          </option>
        ))}
      </select>
    </div>
  );
}
```

Create `components/LavadoresPicker.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

interface Lavador {
  id: string;
  email: string;
}

interface LavadoresPickerProps {
  value: string[];
  onChange: (lavadorIds: string[]) => void;
}

export function LavadoresPicker({ value, onChange }: LavadoresPickerProps) {
  const [lavadores, setLavadores] = useState<Lavador[]>([]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    supabase.from("usuarios_publicos").select("id, email").then(({ data }) => {
      setLavadores((data as Lavador[]) ?? []);
    });
  }, []);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  return (
    <fieldset>
      <legend>Lavadores</legend>
      {lavadores.map((l) => (
        <label key={l.id} className="mr-4 block">
          <input type="checkbox" checked={value.includes(l.id)} onChange={() => toggle(l.id)} />
          {` ${l.email}`}
        </label>
      ))}
    </fieldset>
  );
}
```

> `LavadoresPicker` reads from a `usuarios_publicos` view. Add it in Task 2's
> follow-up migration file `supabase/migrations/0004_usuarios_view.sql`:
> `create view usuarios_publicos as select id, email from auth.users;` plus
> `grant select on usuarios_publicos to authenticated;` — run
> `npx supabase db reset` again before continuing.

- [ ] **Step 6: Wire the "Nuevo chequeo" page**

Create `app/chequeos/new/page.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { crearChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { ChecklistForm } from "@/components/ChecklistForm";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [tipoServicio, setTipoServicio] = useState("");
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden").then(
      setPuntos
    );
  }, []);

  async function handleChecklistSubmit(items: ChequeoItemInput[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const chequeoId = await crearChequeo(supabase, {
        vehiculoId,
        tipoServicio,
        registradoPor: user.id,
        lavadores,
        items,
      });
      router.push(`/chequeos/${chequeoId}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
      <div>
        <label htmlFor="tipoServicio">Tipo de servicio</label>
        <input
          id="tipoServicio"
          value={tipoServicio}
          onChange={(e) => setTipoServicio(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && tipoServicio && lavadores.length > 0 && (
        <ChecklistForm puntos={puntos} onSubmit={handleChecklistSubmit} />
      )}
    </main>
  );
}
```

- [ ] **Step 7: Commit**

```bash
git add components/ChecklistForm.tsx components/VehiculoPicker.tsx components/LavadoresPicker.tsx app/chequeos supabase/migrations/0004_usuarios_view.sql tests/unit/checklist-form.test.tsx
git commit -m "feat: add nuevo chequeo flow with checklist, vehiculo and lavadores pickers"
```

---

## Task 9: Domain + UI — Generar Falla desde Punto "Corregir" con Fotos

**Files:**
- Create: `lib/domain/fallas.ts`
- Create: `lib/storage/uploadFallaFoto.ts`
- Create: `components/FallaForm.tsx`
- Test: `tests/integration/fallas.test.ts`
- Test: `tests/unit/upload-falla-foto.test.ts`

**Interfaces:**
- Consumes: `fallaSchema` (Task 5), `chequeo_items` rows produced by Task 7.
- Produces: `crearFalla(supabase, input: FallaInput): Promise<string>`,
  `uploadFallaFoto(supabase, fallaId, file): Promise<string>` — reused as-is
  by Task 10 (falla suelta) and Task 13 (mantenimiento links to a `falla`).

- [ ] **Step 1: Write the failing integration test for `crearFalla`**

Create `tests/integration/fallas.test.ts`:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearFalla } from "@/lib/domain/fallas";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let usuarioId: string;
let vehiculoId: string;

beforeAll(async () => {
  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `reportero-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: "XY987ZW", marca_modelo: "Ford Ranger", tipo: "camioneta" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;
});

describe("crearFalla", () => {
  it("rejects a falla with an empty description", async () => {
    await expect(
      crearFalla(supabase, {
        descripcion: "",
        chequeoItemId: null,
        vehiculoId,
        equipoId: null,
        productoId: null,
      }, usuarioId)
    ).rejects.toThrow(/descripción/i);
  });

  it("creates an open falla with a description", async () => {
    const fallaId = await crearFalla(
      supabase,
      {
        descripcion: "Rayón profundo en el guardafangos delantero",
        chequeoItemId: null,
        vehiculoId,
        equipoId: null,
        productoId: null,
      },
      usuarioId
    );

    const { data } = await supabase.from("fallas").select("estado").eq("id", fallaId).single();
    expect(data?.estado).toBe("abierta");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/fallas.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/fallas'`

- [ ] **Step 3: Implement `crearFalla`**

Create `lib/domain/fallas.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { fallaSchema } from "@/lib/domain/validation";
import type { FallaInput } from "@/lib/domain/types";

export async function crearFalla(
  supabase: SupabaseClient,
  input: FallaInput,
  reportadoPor: string
): Promise<string> {
  const parsed = fallaSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de falla inválidos");
  }

  const { data, error } = await supabase
    .from("fallas")
    .insert({
      chequeo_item_id: input.chequeoItemId,
      vehiculo_id: input.vehiculoId,
      equipo_id: input.equipoId,
      producto_id: input.productoId,
      descripcion: input.descripcion,
      reportado_por: reportadoPor,
      estado: "abierta",
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function marcarFallaResuelta(
  supabase: SupabaseClient,
  fallaId: string
): Promise<void> {
  const { error } = await supabase.from("fallas").update({ estado: "resuelta" }).eq("id", fallaId);
  if (error) throw new Error(error.message);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/fallas.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 5: Write the failing unit test for photo upload with retry**

Create `tests/unit/upload-falla-foto.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { uploadFallaFoto } from "@/lib/storage/uploadFallaFoto";

function buildSupabaseMock(uploadImpl: () => Promise<{ error: unknown }>) {
  const insert = vi.fn().mockResolvedValue({ error: null });
  return {
    storage: {
      from: vi.fn().mockReturnValue({ upload: vi.fn().mockImplementation(uploadImpl) }),
    },
    from: vi.fn().mockReturnValue({ insert }),
    _insert: insert,
  };
}

const fakeFile = new File(["contenido"], "falla.jpg", { type: "image/jpeg" });

describe("uploadFallaFoto", () => {
  it("retries once after a transient upload failure and then succeeds", async () => {
    let attempts = 0;
    const supabase = buildSupabaseMock(async () => {
      attempts += 1;
      if (attempts === 1) return { error: { message: "network error" } };
      return { error: null };
    });

    const url = await uploadFallaFoto(supabase as any, "falla-1", fakeFile);

    expect(attempts).toBe(2);
    expect(url).toContain("falla-1");
    expect(supabase._insert).toHaveBeenCalled();
  });

  it("throws after the retry also fails", async () => {
    const supabase = buildSupabaseMock(async () => ({ error: { message: "network error" } }));

    await expect(uploadFallaFoto(supabase as any, "falla-1", fakeFile)).rejects.toThrow(
      /network error/i
    );
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test -- tests/unit/upload-falla-foto.test.ts`
Expected: FAIL — `Cannot find module '@/lib/storage/uploadFallaFoto'`

- [ ] **Step 7: Implement `uploadFallaFoto` with one automatic retry**

Create `lib/storage/uploadFallaFoto.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

export async function uploadFallaFoto(
  supabase: SupabaseClient,
  fallaId: string,
  file: File
): Promise<string> {
  const path = `${fallaId}/${Date.now()}-${file.name}`;
  const bucket = supabase.storage.from("falla-fotos");

  let lastError: { message: string } | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await bucket.upload(path, file);
    if (!error) {
      const { error: insertError } = await supabase
        .from("falla_fotos")
        .insert({ falla_id: fallaId, url: path });
      if (insertError) throw new Error(insertError.message);
      return path;
    }
    lastError = error as { message: string };
  }
  throw new Error(lastError?.message ?? "No se pudo subir la foto");
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test -- tests/unit/upload-falla-foto.test.ts`
Expected: PASS (2 tests)

- [ ] **Step 9: Implement `FallaForm` and wire it into the checklist flow**

Create `components/FallaForm.tsx`:

```tsx
"use client";

import { useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { crearFalla } from "@/lib/domain/fallas";
import { uploadFallaFoto } from "@/lib/storage/uploadFallaFoto";
import { listarActivos } from "@/lib/domain/catalogos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { useEffect } from "react";
import type { Equipo, Producto } from "@/lib/domain/types";

interface FallaFormProps {
  vehiculoId: string | null;
  chequeoItemId: string | null;
  onCreated: (fallaId: string) => void;
}

export function FallaForm({ vehiculoId, chequeoItemId, onCreated }: FallaFormProps) {
  const { user } = useCurrentUser();
  const [descripcion, setDescripcion] = useState("");
  const [equipoId, setEquipoId] = useState<string | null>(null);
  const [productoId, setProductoId] = useState<string | null>(null);
  const [fotos, setFotos] = useState<FileList | null>(null);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Equipo>(supabase.from.bind(supabase), "equipos", "nombre").then(setEquipos);
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre").then(setProductos);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const fallaId = await crearFalla(
        supabase,
        { descripcion, chequeoItemId, vehiculoId, equipoId, productoId },
        user.id
      );
      if (fotos) {
        for (const file of Array.from(fotos)) {
          await uploadFallaFoto(supabase, fallaId, file);
        }
      }
      onCreated(fallaId);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded border border-red-300 p-3">
      <div>
        <label htmlFor="descripcion">Descripción de la falla</label>
        <textarea
          id="descripcion"
          required
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <div>
        <label htmlFor="equipo">Equipo causante (opcional)</label>
        <select
          id="equipo"
          value={equipoId ?? ""}
          onChange={(e) => setEquipoId(e.target.value || null)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Ninguno</option>
          {equipos.map((eq) => (
            <option key={eq.id} value={eq.id}>
              {eq.nombre}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="producto">Producto causante (opcional)</label>
        <select
          id="producto"
          value={productoId ?? ""}
          onChange={(e) => setProductoId(e.target.value || null)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Ninguno</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="fotos">Fotos</label>
        <input
          id="fotos"
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => setFotos(e.target.files)}
          className="mt-1 w-full"
        />
      </div>
      {error && <p className="text-red-600">{error}</p>}
      <button type="submit" className="rounded bg-red-600 px-4 py-2 text-white">
        Guardar falla
      </button>
    </form>
  );
}
```

- [ ] **Step 10: Commit**

```bash
git add lib/domain/fallas.ts lib/storage/uploadFallaFoto.ts components/FallaForm.tsx tests/integration/fallas.test.ts tests/unit/upload-falla-foto.test.ts
git commit -m "feat: add falla creation domain logic, photo upload with retry, and FallaForm"
```

---

## Task 10: UI — Reportar Falla Suelta

**Files:**
- Create: `app/fallas/new/page.tsx`
- Test: `tests/unit/falla-suelta-page.test.tsx`

**Interfaces:**
- Consumes: `FallaForm` (Task 9), `VehiculoPicker` (Task 8).
- Produces: a standalone route (`/fallas/new`) — no new exports (leaf page).

- [ ] **Step 1: Write the failing test**

Create `tests/unit/falla-suelta-page.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/FallaForm", () => ({
  FallaForm: ({ vehiculoId }: { vehiculoId: string | null }) => (
    <div data-testid="falla-form">vehiculo:{vehiculoId ?? "none"}</div>
  ),
}));
vi.mock("@/components/VehiculoPicker", () => ({
  VehiculoPicker: () => <div data-testid="vehiculo-picker" />,
}));

import FallaSueltaPage from "@/app/fallas/new/page";

describe("FallaSueltaPage", () => {
  it("renders the vehiculo picker and the falla form", () => {
    render(<FallaSueltaPage />);
    expect(screen.getByTestId("vehiculo-picker")).toBeInTheDocument();
    expect(screen.getByTestId("falla-form")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/falla-suelta-page.test.tsx`
Expected: FAIL — `Cannot find module '@/app/fallas/new/page'`

- [ ] **Step 3: Implement the page**

Create `app/fallas/new/page.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { FallaForm } from "@/components/FallaForm";

export default function FallaSueltaPage() {
  const router = useRouter();
  const [vehiculoId, setVehiculoId] = useState<string | null>(null);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Reportar falla</h1>
      <VehiculoPicker value={vehiculoId ?? ""} onChange={setVehiculoId} />
      <FallaForm
        vehiculoId={vehiculoId}
        chequeoItemId={null}
        onCreated={() => router.push("/fallas")}
      />
    </main>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/falla-suelta-page.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/fallas/new tests/unit/falla-suelta-page.test.tsx
git commit -m "feat: add standalone falla reporting page"
```

---

## Task 11: Domain — Registrar Uso de Producto (Stock Atómico)

**Files:**
- Create: `lib/domain/productos.ts`
- Test: `tests/integration/productos.test.ts`

**Interfaces:**
- Consumes: `registrar_uso_producto` RPC (Task 2).
- Produces: `registrarUsoProducto(supabase, chequeoId, productoId, cantidad): Promise<void>`
  — used by Task 12 (UI) and read back by Task 14's stock-alert query.

- [ ] **Step 1: Write the failing integration test, including a concurrency check**

Create `tests/integration/productos.test.ts`:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarUsoProducto } from "@/lib/domain/productos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let productoId: string;
let vehiculoId: string;
let usuarioId: string;
let chequeoId: string;

beforeAll(async () => {
  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: "Shampoo", unidad_medida: "litros", stock_actual: 100, stock_minimo: 10 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: "PQ111RS", marca_modelo: "Chevrolet NPR", tipo: "camion" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `stock-${Date.now()}@lavado.test`,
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
});

describe("registrarUsoProducto", () => {
  it("decrements stock and records the usage row", async () => {
    await registrarUsoProducto(supabase, chequeoId, productoId, 5);

    const { data } = await supabase.from("productos").select("stock_actual").eq("id", productoId).single();
    expect(data?.stock_actual).toBe(95);
  });

  it("keeps stock consistent under 10 concurrent uses of 1 unit each", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => registrarUsoProducto(supabase, chequeoId, productoId, 1))
    );

    const { data } = await supabase.from("productos").select("stock_actual").eq("id", productoId).single();
    expect(data?.stock_actual).toBe(85); // 95 - 10
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/productos.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/productos'`

- [ ] **Step 3: Implement `registrarUsoProducto`**

Create `lib/domain/productos.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

export async function registrarUsoProducto(
  supabase: SupabaseClient,
  chequeoId: string,
  productoId: string,
  cantidad: number
): Promise<void> {
  if (cantidad <= 0) {
    throw new Error("La cantidad debe ser mayor a cero");
  }
  const { error } = await supabase.rpc("registrar_uso_producto", {
    p_chequeo_id: chequeoId,
    p_producto_id: productoId,
    p_cantidad: cantidad,
  });
  if (error) throw new Error(error.message);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/productos.test.ts`
Expected: PASS (2 tests) — the concurrency test passes because
`registrar_uso_producto` performs the `UPDATE ... SET stock_actual =
stock_actual - p_cantidad` inside a single Postgres statement, which takes
a row lock and serializes concurrent callers automatically.

- [ ] **Step 5: Commit**

```bash
git add lib/domain/productos.ts tests/integration/productos.test.ts
git commit -m "feat: add atomic product usage/stock domain function"
```

---

## Task 12: UI — Paso de Productos Usados en el Chequeo

**Files:**
- Create: `components/ProductoUsoForm.tsx`
- Modify: `app/chequeos/new/page.tsx`
- Test: `tests/unit/producto-uso-form.test.tsx`

**Interfaces:**
- Consumes: `registrarUsoProducto` (Task 11), `listarActivos` (Task 6).
- Produces: `ProductoUsoForm` emits `onSubmit(usos: { productoId: string; cantidad: number }[])`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/producto-uso-form.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";

const productos = [
  { id: "prod-1", nombre: "Shampoo", unidadMedida: "litros", stockActual: 50, stockMinimo: 5, activo: true },
];

describe("ProductoUsoForm", () => {
  it("submits the selected product and quantity", () => {
    const onSubmit = vi.fn();
    render(<ProductoUsoForm productos={productos} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/producto/i), { target: { value: "prod-1" } });
    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /agregar producto/i }));

    expect(onSubmit).toHaveBeenCalledWith([{ productoId: "prod-1", cantidad: 2 }]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/producto-uso-form.test.tsx`
Expected: FAIL — `Cannot find module '@/components/ProductoUsoForm'`

- [ ] **Step 3: Implement `ProductoUsoForm`**

Create `components/ProductoUsoForm.tsx`:

```tsx
"use client";

import { useState } from "react";
import type { Producto } from "@/lib/domain/types";

interface UsoProducto {
  productoId: string;
  cantidad: number;
}

interface ProductoUsoFormProps {
  productos: Producto[];
  onSubmit: (usos: UsoProducto[]) => void;
}

export function ProductoUsoForm({ productos, onSubmit }: ProductoUsoFormProps) {
  const [usos, setUsos] = useState<UsoProducto[]>([]);
  const [productoId, setProductoId] = useState("");
  const [cantidad, setCantidad] = useState("");

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const nuevos = [...usos, { productoId, cantidad: Number(cantidad) }];
    setUsos(nuevos);
    onSubmit(nuevos);
    setProductoId("");
    setCantidad("");
  }

  return (
    <form onSubmit={handleAdd} className="space-y-2 rounded border p-3">
      <div>
        <label htmlFor="producto">Producto</label>
        <select
          id="producto"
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
          min="0.01"
          step="0.01"
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-white">
        Agregar producto
      </button>
      <ul>
        {usos.map((u, i) => (
          <li key={i}>
            {productos.find((p) => p.id === u.productoId)?.nombre}: {u.cantidad}
          </li>
        ))}
      </ul>
    </form>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/producto-uso-form.test.tsx`
Expected: PASS

- [ ] **Step 5: Wire `ProductoUsoForm` into `app/chequeos/new/page.tsx`**

In `app/chequeos/new/page.tsx`, add the product-usage step after a chequeo
is created (so `chequeoId` is available) and before navigating away:

```tsx
// Add to imports:
import { ProductoUsoForm } from "@/components/ProductoUsoForm";
import { registrarUsoProducto } from "@/lib/domain/productos";
import type { Producto } from "@/lib/domain/types";

// Add state near the other useState calls:
const [chequeoId, setChequeoId] = useState<string | null>(null);
const [productos, setProductos] = useState<Producto[]>([]);

// Extend the puntos-loading effect to also load productos:
useEffect(() => {
  const supabase = createBrowserSupabaseClient();
  listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre").then(setProductos);
}, []);

// Change handleChecklistSubmit to stop navigating immediately and instead reveal the product step:
async function handleChecklistSubmit(items: ChequeoItemInput[]) {
  if (!user) return;
  setError(null);
  try {
    const supabase = createBrowserSupabaseClient();
    const id = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio,
      registradoPor: user.id,
      lavadores,
      items,
    });
    setChequeoId(id);
  } catch (err) {
    setError((err as Error).message);
  }
}

async function handleProductosSubmit(usos: { productoId: string; cantidad: number }[]) {
  if (!chequeoId) return;
  const supabase = createBrowserSupabaseClient();
  for (const uso of usos) {
    await registrarUsoProducto(supabase, chequeoId, uso.productoId, uso.cantidad);
  }
  router.push(`/chequeos/${chequeoId}`);
}

// In the JSX, replace the ChecklistForm block:
{vehiculoId && tipoServicio && lavadores.length > 0 && !chequeoId && (
  <ChecklistForm puntos={puntos} onSubmit={handleChecklistSubmit} />
)}
{chequeoId && <ProductoUsoForm productos={productos} onSubmit={handleProductosSubmit} />}
```

- [ ] **Step 6: Commit**

```bash
git add components/ProductoUsoForm.tsx app/chequeos/new/page.tsx tests/unit/producto-uso-form.test.tsx
git commit -m "feat: add product usage step to the chequeo flow"
```

---

## Task 13: Domain + UI — Mantenimientos de Equipo

**Files:**
- Create: `lib/domain/mantenimientos.ts`
- Create: `app/mantenimientos/new/page.tsx`
- Create: `app/mantenimientos/page.tsx`
- Test: `tests/integration/mantenimientos.test.ts`

**Interfaces:**
- Consumes: `marcarFallaResuelta` (Task 9), `listarActivos` (Task 6).
- Produces: `registrarMantenimiento(supabase, input): Promise<string>` —
  used by Task 14's equipment maintenance history query.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/mantenimientos.test.ts`:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarMantenimiento } from "@/lib/domain/mantenimientos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let equipoId: string;
let usuarioId: string;
let fallaId: string;
let vehiculoId: string;

beforeAll(async () => {
  const { data: equipo } = await supabase
    .from("equipos")
    .insert({ nombre: "Hidrolavadora 2" })
    .select()
    .single();
  equipoId = equipo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `mantenimiento-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: "MN222OP", marca_modelo: "Nissan Frontier", tipo: "camioneta" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: falla } = await supabase
    .from("fallas")
    .insert({
      vehiculo_id: vehiculoId,
      equipo_id: equipoId,
      descripcion: "La hidrolavadora perdió presión",
      reportado_por: usuarioId,
      estado: "abierta",
    })
    .select()
    .single();
  fallaId = falla!.id;
});

describe("registrarMantenimiento", () => {
  it("records the maintenance and resolves the linked falla", async () => {
    await registrarMantenimiento(supabase, {
      equipoId,
      descripcion: "Se cambió el empaque de la bomba",
      realizadoPor: usuarioId,
      fallaId,
    });

    const { data: mantenimientos } = await supabase
      .from("mantenimientos_equipo")
      .select("descripcion")
      .eq("equipo_id", equipoId);
    expect(mantenimientos).toHaveLength(1);

    const { data: falla } = await supabase.from("fallas").select("estado").eq("id", fallaId).single();
    expect(falla?.estado).toBe("resuelta");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/mantenimientos.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/mantenimientos'`

- [ ] **Step 3: Implement `registrarMantenimiento`**

Create `lib/domain/mantenimientos.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { marcarFallaResuelta } from "@/lib/domain/fallas";

export interface RegistrarMantenimientoInput {
  equipoId: string;
  descripcion: string;
  realizadoPor: string;
  fallaId: string | null;
}

export async function registrarMantenimiento(
  supabase: SupabaseClient,
  input: RegistrarMantenimientoInput
): Promise<string> {
  if (!input.descripcion.trim()) {
    throw new Error("La descripción del mantenimiento es obligatoria");
  }

  const { data, error } = await supabase
    .from("mantenimientos_equipo")
    .insert({
      equipo_id: input.equipoId,
      descripcion: input.descripcion,
      realizado_por: input.realizadoPor,
      falla_id: input.fallaId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  if (input.fallaId) {
    await marcarFallaResuelta(supabase, input.fallaId);
  }

  return data.id as string;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/mantenimientos.test.ts`
Expected: PASS

- [ ] **Step 5: Implement the maintenance pages**

Create `app/mantenimientos/new/page.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarMantenimiento } from "@/lib/domain/mantenimientos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import type { Equipo } from "@/lib/domain/types";

interface FallaAbierta {
  id: string;
  descripcion: string;
}

export default function NuevoMantenimientoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [fallasAbiertas, setFallasAbiertas] = useState<FallaAbierta[]>([]);
  const [equipoId, setEquipoId] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [fallaId, setFallaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Equipo>(supabase.from.bind(supabase), "equipos", "nombre").then(setEquipos);
  }, []);

  useEffect(() => {
    if (!equipoId) {
      setFallasAbiertas([]);
      return;
    }
    const supabase = createBrowserSupabaseClient();
    supabase
      .from("fallas")
      .select("id, descripcion")
      .eq("equipo_id", equipoId)
      .eq("estado", "abierta")
      .then(({ data }) => setFallasAbiertas((data as FallaAbierta[]) ?? []));
  }, [equipoId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await registrarMantenimiento(supabase, {
        equipoId,
        descripcion,
        realizadoPor: user.id,
        fallaId,
      });
      router.push("/mantenimientos");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Registrar mantenimiento</h1>
      <form onSubmit={handleSubmit} className="space-y-2">
        <div>
          <label htmlFor="equipo">Equipo</label>
          <select
            id="equipo"
            value={equipoId}
            onChange={(e) => setEquipoId(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un equipo</option>
            {equipos.map((eq) => (
              <option key={eq.id} value={eq.id}>
                {eq.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="descripcion">Qué se hizo</label>
          <textarea
            id="descripcion"
            required
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        {fallasAbiertas.length > 0 && (
          <div>
            <label htmlFor="falla">Falla relacionada (opcional)</label>
            <select
              id="falla"
              value={fallaId ?? ""}
              onChange={(e) => setFallaId(e.target.value || null)}
              className="mt-1 w-full rounded border p-2"
            >
              <option value="">Ninguna</option>
              {fallasAbiertas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.descripcion}
                </option>
              ))}
            </select>
          </div>
        )}
        {error && <p className="text-red-600">{error}</p>}
        <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-white">
          Guardar mantenimiento
        </button>
      </form>
    </main>
  );
}
```

Create `app/mantenimientos/page.tsx`:

```tsx
import { createServerSupabaseClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function MantenimientosPage() {
  const supabase = await createServerSupabaseClient();
  const { data: mantenimientos } = await supabase
    .from("mantenimientos_equipo")
    .select("id, fecha, descripcion, equipos(nombre)")
    .order("fecha", { ascending: false });

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Historial de mantenimientos</h1>
        <Link href="/mantenimientos/new" className="rounded bg-blue-600 px-4 py-2 text-white">
          Registrar mantenimiento
        </Link>
      </div>
      <ul className="divide-y">
        {(mantenimientos ?? []).map((m: any) => (
          <li key={m.id} className="py-2">
            <strong>{m.equipos?.nombre}</strong> — {new Date(m.fecha).toLocaleDateString("es-VE")}
            <p>{m.descripcion}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add lib/domain/mantenimientos.ts app/mantenimientos tests/integration/mantenimientos.test.ts
git commit -m "feat: add equipment maintenance domain logic and pages"
```

---

## Task 14: Domain — Consultas de Reportes

**Files:**
- Create: `lib/domain/reportes.ts`
- Test: `tests/integration/reportes.test.ts`

**Interfaces:**
- Consumes: data produced by Tasks 7–13 (`fallas`, `chequeo_lavadores`,
  `chequeo_items`, `productos`).
- Produces:
  - `historialFallas(supabase, filtros): Promise<FallaReporte[]>`
  - `rankingFallasPorLavador(supabase, desde, hasta): Promise<RankingLavador[]>`
  - `fallasPorPuntoChecklist(supabase): Promise<{ punto: string; total: number }[]>`
  - `productosBajoStockMinimo(supabase): Promise<Producto[]>`
  Used by Task 15 (reports UI) and Task 16 (export).

- [ ] **Step 1: Write the failing integration test for the lavador ranking (the highest-risk query — it must count one failure per lavador, not one per chequeo)**

Create `tests/integration/reportes.test.ts`:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearChequeo } from "@/lib/domain/chequeos";
import { rankingFallasPorLavador } from "@/lib/domain/reportes";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let lavadorA: string;
let lavadorB: string;
let vehiculoId: string;
let puntoIds: string[];

beforeAll(async () => {
  const { data: userA } = await supabase.auth.admin.createUser({
    email: `lavador-a-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  lavadorA = userA!.user!.id;

  const { data: userB } = await supabase.auth.admin.createUser({
    email: `lavador-b-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  lavadorB = userB!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: "RK333ST", marca_modelo: "Toyota Corolla", tipo: "carro" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

describe("rankingFallasPorLavador", () => {
  it("counts one failure per lavador when they worked together on the same chequeo", async () => {
    await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: lavadorA,
      lavadores: [lavadorA, lavadorB],
      items: puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i === 0 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i === 0 ? "Retrovisor izquierdo roto" : undefined,
      })),
    });

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    const entradaA = ranking.find((r) => r.usuarioId === lavadorA);
    const entradaB = ranking.find((r) => r.usuarioId === lavadorB);
    expect(entradaA?.totalFallas).toBe(1);
    expect(entradaB?.totalFallas).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: FAIL — `Cannot find module '@/lib/domain/reportes'`

- [ ] **Step 3: Implement the reporting queries**

Create `lib/domain/reportes.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Producto } from "@/lib/domain/types";

export interface FiltrosHistorialFallas {
  vehiculoId?: string;
  equipoId?: string;
  desde?: string;
  hasta?: string;
}

export interface FallaReporte {
  id: string;
  descripcion: string;
  fecha: string;
  estado: "abierta" | "resuelta";
  vehiculoId: string | null;
  equipoId: string | null;
}

export async function historialFallas(
  supabase: SupabaseClient,
  filtros: FiltrosHistorialFallas
): Promise<FallaReporte[]> {
  let query = supabase
    .from("fallas")
    .select("id, descripcion, fecha, estado, vehiculo_id, equipo_id")
    .order("fecha", { ascending: false });

  if (filtros.vehiculoId) query = query.eq("vehiculo_id", filtros.vehiculoId);
  if (filtros.equipoId) query = query.eq("equipo_id", filtros.equipoId);
  if (filtros.desde) query = query.gte("fecha", filtros.desde);
  if (filtros.hasta) query = query.lte("fecha", filtros.hasta);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((f) => ({
    id: f.id,
    descripcion: f.descripcion,
    fecha: f.fecha,
    estado: f.estado,
    vehiculoId: f.vehiculo_id,
    equipoId: f.equipo_id,
  }));
}

export interface RankingLavador {
  usuarioId: string;
  totalFallas: number;
}

export async function rankingFallasPorLavador(
  supabase: SupabaseClient,
  desde: string | null,
  hasta: string | null
): Promise<RankingLavador[]> {
  let fallasQuery = supabase
    .from("fallas")
    .select("chequeo_item_id, fecha")
    .not("chequeo_item_id", "is", null);
  if (desde) fallasQuery = fallasQuery.gte("fecha", desde);
  if (hasta) fallasQuery = fallasQuery.lte("fecha", hasta);

  const { data: fallas, error: fallasError } = await fallasQuery;
  if (fallasError) throw new Error(fallasError.message);
  if (!fallas || fallas.length === 0) return [];

  const chequeoItemIds = fallas.map((f) => f.chequeo_item_id as string);
  const { data: items, error: itemsError } = await supabase
    .from("chequeo_items")
    .select("id, chequeo_id")
    .in("id", chequeoItemIds);
  if (itemsError) throw new Error(itemsError.message);

  const chequeoIds = [...new Set((items ?? []).map((i) => i.chequeo_id))];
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

  const conteo = new Map<string, number>();
  for (const falla of fallas) {
    const chequeoId = chequeoIdPorItem.get(falla.chequeo_item_id as string);
    if (!chequeoId) continue;
    for (const usuarioId of lavadoresPorChequeo.get(chequeoId) ?? []) {
      conteo.set(usuarioId, (conteo.get(usuarioId) ?? 0) + 1);
    }
  }

  return Array.from(conteo.entries())
    .map(([usuarioId, totalFallas]) => ({ usuarioId, totalFallas }))
    .sort((a, b) => b.totalFallas - a.totalFallas);
}

export async function fallasPorPuntoChecklist(
  supabase: SupabaseClient
): Promise<{ punto: string; total: number }[]> {
  const { data, error } = await supabase
    .from("fallas")
    .select("chequeo_items(punto_checklist_id, puntos_checklist(nombre))")
    .not("chequeo_item_id", "is", null);
  if (error) throw new Error(error.message);

  const conteo = new Map<string, number>();
  for (const fila of (data ?? []) as any[]) {
    const nombre = fila.chequeo_items?.puntos_checklist?.nombre;
    if (!nombre) continue;
    conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1);
  }
  return Array.from(conteo.entries())
    .map(([punto, total]) => ({ punto, total }))
    .sort((a, b) => b.total - a.total);
}

export async function productosBajoStockMinimo(supabase: SupabaseClient): Promise<Producto[]> {
  const { data, error } = await supabase
    .from("productos")
    .select("*")
    .eq("activo", true)
    .filter("stock_actual", "lte", "stock_minimo");
  if (error) throw new Error(error.message);
  return (data ?? []) as Producto[];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx dotenv -e .env.test.local -- npm test -- tests/integration/reportes.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/domain/reportes.ts tests/integration/reportes.test.ts
git commit -m "feat: add reporting queries including per-lavador failure ranking"
```

---

## Task 15: UI — Página de Reportes

**Files:**
- Create: `app/reportes/page.tsx`
- Create: `components/RankingLavadores.tsx`
- Test: `tests/unit/ranking-lavadores.test.tsx`

**Interfaces:**
- Consumes: `rankingFallasPorLavador`, `historialFallas`,
  `fallasPorPuntoChecklist`, `productosBajoStockMinimo` (Task 14).
- Produces: the `/reportes` route (leaf) and `RankingLavadores` component
  reused by Task 16 for the export button's on-screen table.

- [ ] **Step 1: Write the failing test for `RankingLavadores`**

Create `tests/unit/ranking-lavadores.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RankingLavadores } from "@/components/RankingLavadores";

describe("RankingLavadores", () => {
  it("renders each lavador's email and failure count in descending order", () => {
    render(
      <RankingLavadores
        ranking={[
          { usuarioId: "u1", email: "ana@lavado.com", totalFallas: 5 },
          { usuarioId: "u2", email: "luis@lavado.com", totalFallas: 2 },
        ]}
      />
    );

    const filas = screen.getAllByRole("row");
    expect(filas[1]).toHaveTextContent("ana@lavado.com");
    expect(filas[1]).toHaveTextContent("5");
    expect(filas[2]).toHaveTextContent("luis@lavado.com");
    expect(filas[2]).toHaveTextContent("2");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/ranking-lavadores.test.tsx`
Expected: FAIL — `Cannot find module '@/components/RankingLavadores'`

- [ ] **Step 3: Implement `RankingLavadores`**

Create `components/RankingLavadores.tsx`:

```tsx
interface RankingLavadoresProps {
  ranking: { usuarioId: string; email: string; totalFallas: number }[];
}

export function RankingLavadores({ ranking }: RankingLavadoresProps) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr>
          <th>Lavador</th>
          <th>Fallas</th>
        </tr>
      </thead>
      <tbody>
        {ranking.map((r) => (
          <tr key={r.usuarioId}>
            <td>{r.email}</td>
            <td>{r.totalFallas}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/ranking-lavadores.test.tsx`
Expected: PASS

- [ ] **Step 5: Implement the reports page**

Create `app/reportes/page.tsx`:

```tsx
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
} from "@/lib/domain/reportes";
import { RankingLavadores } from "@/components/RankingLavadores";

export default async function ReportesPage() {
  const supabase = await createServerSupabaseClient();

  const [historial, ranking, porPunto, stockBajo] = await Promise.all([
    historialFallas(supabase, {}),
    rankingFallasPorLavador(supabase, null, null),
    fallasPorPuntoChecklist(supabase),
    productosBajoStockMinimo(supabase),
  ]);

  const { data: usuarios } = await supabase.from("usuarios_publicos").select("id, email");
  const emailPorId = new Map((usuarios ?? []).map((u: any) => [u.id, u.email]));
  const rankingConEmail = ranking.map((r) => ({
    ...r,
    email: emailPorId.get(r.usuarioId) ?? r.usuarioId,
  }));

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4">
      <h1 className="text-xl font-semibold">Reportes</h1>

      <section>
        <h2 className="mb-2 text-lg font-medium">Ranking de fallas por lavador</h2>
        <RankingLavadores ranking={rankingConEmail} />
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
        <ul className="divide-y">
          {historial.map((f) => (
            <li key={f.id} className="py-2">
              {new Date(f.fecha).toLocaleDateString("es-VE")} — {f.descripcion} ({f.estado})
            </li>
          ))}
        </ul>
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

- [ ] **Step 6: Commit**

```bash
git add app/reportes components/RankingLavadores.tsx tests/unit/ranking-lavadores.test.tsx
git commit -m "feat: add reports page with lavador ranking, checklist stats and stock alert"
```

---

## Task 16: Exportación a Excel y PDF

**Files:**
- Create: `lib/export/exportHistorialFallas.ts`
- Create: `components/ExportButtons.tsx`
- Modify: `app/reportes/page.tsx`
- Test: `tests/unit/export-historial-fallas.test.ts`

**Interfaces:**
- Consumes: `FallaReporte[]` shape from `historialFallas` (Task 14).
- Produces: `buildExcelWorkbook(fallas): ArrayBuffer`,
  `buildPdfDocument(fallas): Blob` — no further consumers (top of the
  dependency chain).

- [ ] **Step 1: Install export libraries**

```bash
npm install xlsx jspdf jspdf-autotable
```

- [ ] **Step 2: Write the failing test for the Excel builder**

Create `tests/unit/export-historial-fallas.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { buildExcelWorkbook } from "@/lib/export/exportHistorialFallas";

describe("buildExcelWorkbook", () => {
  it("produces a workbook with one row per falla plus the header", () => {
    const workbook = buildExcelWorkbook([
      {
        id: "1",
        descripcion: "Rayón en la puerta",
        fecha: "2026-08-01T10:00:00Z",
        estado: "abierta",
        vehiculoId: "veh-1",
        equipoId: null,
      },
    ]);

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ Descripción: "Rayón en la puerta", Estado: "abierta" });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- tests/unit/export-historial-fallas.test.ts`
Expected: FAIL — `Cannot find module '@/lib/export/exportHistorialFallas'`

- [ ] **Step 4: Implement the Excel and PDF builders**

Create `lib/export/exportHistorialFallas.ts`:

```ts
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { FallaReporte } from "@/lib/domain/reportes";

function toRow(f: FallaReporte) {
  return {
    Fecha: new Date(f.fecha).toLocaleDateString("es-VE"),
    Descripción: f.descripcion,
    Estado: f.estado,
  };
}

export function buildExcelWorkbook(fallas: FallaReporte[]): XLSX.WorkBook {
  const sheet = XLSX.utils.json_to_sheet(fallas.map(toRow));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Fallas");
  return workbook;
}

export function buildPdfDocument(fallas: FallaReporte[]): jsPDF {
  const doc = new jsPDF();
  doc.text("Historial de fallas", 14, 16);
  autoTable(doc, {
    startY: 22,
    head: [["Fecha", "Descripción", "Estado"]],
    body: fallas.map((f) => [toRow(f).Fecha, toRow(f).Descripción, toRow(f).Estado]),
  });
  return doc;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- tests/unit/export-historial-fallas.test.ts`
Expected: PASS

- [ ] **Step 6: Implement `ExportButtons` and wire it into the reports page**

Create `components/ExportButtons.tsx`:

```tsx
"use client";

import * as XLSX from "xlsx";
import { buildExcelWorkbook, buildPdfDocument } from "@/lib/export/exportHistorialFallas";
import type { FallaReporte } from "@/lib/domain/reportes";

export function ExportButtons({ fallas }: { fallas: FallaReporte[] }) {
  function exportarExcel() {
    const workbook = buildExcelWorkbook(fallas);
    XLSX.writeFile(workbook, "historial-fallas.xlsx");
  }

  function exportarPdf() {
    const doc = buildPdfDocument(fallas);
    doc.save("historial-fallas.pdf");
  }

  return (
    <div className="flex gap-2">
      <button onClick={exportarExcel} className="rounded bg-green-600 px-3 py-1 text-white">
        Exportar Excel
      </button>
      <button onClick={exportarPdf} className="rounded bg-gray-700 px-3 py-1 text-white">
        Exportar PDF
      </button>
    </div>
  );
}
```

In `app/reportes/page.tsx`, add the import
`import { ExportButtons } from "@/components/ExportButtons";` and render
`<ExportButtons fallas={historial} />` directly under the "Historial de
fallas" `<h2>`.

- [ ] **Step 7: Commit**

```bash
git add lib/export components/ExportButtons.tsx app/reportes/page.tsx tests/unit/export-historial-fallas.test.ts package.json package-lock.json
git commit -m "feat: add Excel and PDF export for the failure history report"
```

---

## Task 17: Robustez de Formularios — Doble Envío y Borrador Local

**Files:**
- Create: `lib/forms/useDraft.ts`
- Create: `lib/forms/useSubmitOnce.ts`
- Modify: `app/chequeos/new/page.tsx`
- Test: `tests/unit/use-submit-once.test.ts`
- Test: `tests/unit/use-draft.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `useSubmitOnce(handler): { submitting: boolean; run: (...args) => Promise<void> }`,
  `useDraft<T>(key, initial): [T, (v: T) => void, () => void]` — applied to
  the chequeo form in this task; available for any future form.

- [ ] **Step 1: Write the failing test for `useSubmitOnce`**

Create `tests/unit/use-submit-once.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";

describe("useSubmitOnce", () => {
  it("ignores a second call while the first is still running", async () => {
    let resolveFirst: () => void = () => {};
    const handler = vi.fn().mockImplementation(
      () => new Promise<void>((resolve) => (resolveFirst = resolve))
    );
    const { result } = renderHook(() => useSubmitOnce(handler));

    act(() => {
      result.current.run();
      result.current.run();
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(result.current.submitting).toBe(true);

    await act(async () => {
      resolveFirst();
      await Promise.resolve();
    });
    expect(result.current.submitting).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/use-submit-once.test.ts`
Expected: FAIL — `Cannot find module '@/lib/forms/useSubmitOnce'`

- [ ] **Step 3: Implement `useSubmitOnce`**

Create `lib/forms/useSubmitOnce.ts`:

```ts
"use client";

import { useCallback, useRef, useState } from "react";

export function useSubmitOnce<Args extends unknown[]>(
  handler: (...args: Args) => Promise<void>
) {
  const [submitting, setSubmitting] = useState(false);
  const runningRef = useRef(false);

  const run = useCallback(
    async (...args: Args) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setSubmitting(true);
      try {
        await handler(...args);
      } finally {
        runningRef.current = false;
        setSubmitting(false);
      }
    },
    [handler]
  );

  return { submitting, run };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/unit/use-submit-once.test.ts`
Expected: PASS

- [ ] **Step 5: Write the failing test for `useDraft`**

Create `tests/unit/use-draft.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDraft } from "@/lib/forms/useDraft";

beforeEach(() => window.sessionStorage.clear());

describe("useDraft", () => {
  it("persists and restores form state across remounts", () => {
    const { result, unmount } = renderHook(() => useDraft("chequeo-nuevo", { tipoServicio: "" }));
    act(() => result.current[1]({ tipoServicio: "Lavado completo" }));
    unmount();

    const { result: result2 } = renderHook(() => useDraft("chequeo-nuevo", { tipoServicio: "" }));
    expect(result2.current[0]).toEqual({ tipoServicio: "Lavado completo" });
  });

  it("clears the persisted draft", () => {
    const { result } = renderHook(() => useDraft("chequeo-nuevo", { tipoServicio: "" }));
    act(() => result.current[1]({ tipoServicio: "Lavado completo" }));
    act(() => result.current[2]());

    expect(window.sessionStorage.getItem("draft:chequeo-nuevo")).toBeNull();
  });
});
```

Note: the app itself never uses browser `localStorage`/`sessionStorage` for
application data — this hook only shields a user from losing in-progress
form input if their Supabase session expires mid-form (spec §6), which is
form-input caching, not app data storage.

- [ ] **Step 6: Run test to verify it fails**

Run: `npm test -- tests/unit/use-draft.test.ts`
Expected: FAIL — `Cannot find module '@/lib/forms/useDraft'`

- [ ] **Step 7: Implement `useDraft`**

Create `lib/forms/useDraft.ts`:

```ts
"use client";

import { useCallback, useEffect, useState } from "react";

export function useDraft<T>(key: string, initial: T): [T, (value: T) => void, () => void] {
  const storageKey = `draft:${key}`;
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    const stored = window.sessionStorage.getItem(storageKey);
    if (stored) setValue(JSON.parse(stored));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = useCallback(
    (next: T) => {
      setValue(next);
      window.sessionStorage.setItem(storageKey, JSON.stringify(next));
    },
    [storageKey]
  );

  const clear = useCallback(() => {
    window.sessionStorage.removeItem(storageKey);
    setValue(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return [value, update, clear];
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npm test -- tests/unit/use-draft.test.ts`
Expected: PASS

- [ ] **Step 9: Wire both hooks into the "Nuevo chequeo" page**

In `app/chequeos/new/page.tsx`:

```tsx
// Add to imports:
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";

// Replace the plain tipoServicio useState with a draft-backed one:
const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", { tipoServicio: "" });

// Bind the input to the draft:
<input
  id="tipoServicio"
  value={draft.tipoServicio}
  onChange={(e) => setDraft({ tipoServicio: e.target.value })}
  className="mt-1 w-full rounded border p-2"
/>

// Wrap handleChecklistSubmit with useSubmitOnce:
const { submitting, run: submitChecklistOnce } = useSubmitOnce(handleChecklistSubmit);

// Pass submitChecklistOnce to ChecklistForm instead of handleChecklistSubmit,
// and disable the submit button while submitting is true (pass `disabled={submitting}`
// into ChecklistForm's button — add a `disabled` prop to ChecklistForm that
// defaults to false and is applied to its <button type="submit">).

// After a successful crearChequeo + registrarUsoProducto flow completes,
// call clearDraft() to remove the stored draft.
```

- [ ] **Step 10: Commit**

```bash
git add lib/forms app/chequeos/new/page.tsx tests/unit/use-submit-once.test.ts tests/unit/use-draft.test.ts
git commit -m "feat: guard against double submits and preserve chequeo draft on session expiry"
```

---

## Task 18: PWA — Manifest, Íconos e Instalabilidad

**Files:**
- Create: `app/manifest.ts`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`
- Create: `public/sw.js`
- Modify: `app/layout.tsx`
- Test: `tests/unit/manifest.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `/manifest.json` route and service worker registration — final
  user-facing requirement from spec §3 ("instalable en la pantalla de
  inicio").

- [ ] **Step 1: Write the failing test for the manifest content**

Create `tests/unit/manifest.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import manifest from "@/app/manifest";

describe("PWA manifest", () => {
  it("declares a standalone display mode and two icon sizes", () => {
    const result = manifest();
    expect(result.display).toBe("standalone");
    expect(result.icons?.map((i) => i.sizes)).toEqual(["192x192", "512x512"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/unit/manifest.test.ts`
Expected: FAIL — `Cannot find module '@/app/manifest'`

- [ ] **Step 3: Generate placeholder icons**

Since there is no source logo yet, generate two solid-color PNG icons from
an inline SVG using `sharp` (ships prebuilt binaries for common platforms,
so it installs without a native toolchain — prefer it over `canvas`, which
needs Cairo/pango and commonly fails to build on a plain Windows/Node
setup):

```bash
mkdir -p public/icons
npm install --save-dev sharp
node -e "
const sharp = require('sharp');
for (const size of [192, 512]) {
  const svg = \`<svg xmlns='http://www.w3.org/2000/svg' width='\${size}' height='\${size}'>
    <rect width='100%' height='100%' fill='#1d4ed8'/>
    <text x='50%' y='50%' font-size='\${Math.floor(size / 4)}' font-family='sans-serif'
      font-weight='bold' fill='#ffffff' text-anchor='middle' dominant-baseline='middle'>CL</text>
  </svg>\`;
  sharp(Buffer.from(svg)).png().toFile(\`public/icons/icon-\${size}.png\`)
    .catch((err) => { console.error(err); process.exit(1); });
}
"
```

Replace these placeholder icons with the real car-wash logo before
production launch.

- [ ] **Step 4: Implement the manifest route**

Create `app/manifest.ts`:

```ts
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Control de Lavado",
    short_name: "Lavado",
    description: "Control de fallas y mantenimiento del área de lavado",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d4ed8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- tests/unit/manifest.test.ts`
Expected: PASS

- [ ] **Step 6: Add a minimal service worker and register it**

Create `public/sw.js`:

```js
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  // No offline caching per spec — always hit the network.
  event.respondWith(fetch(event.request));
});
```

In `app/layout.tsx`, add a registration script inside the `<body>` (after
`{children}`):

```tsx
<script
  dangerouslySetInnerHTML={{
    __html: `
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));
      }
    `,
  }}
/>
```

- [ ] **Step 7: Commit**

```bash
git add app/manifest.ts public/icons public/sw.js app/layout.tsx tests/unit/manifest.test.ts
git commit -m "feat: add PWA manifest, icons, and service worker for installability"
```

---

## Task 19: Despliegue a Vercel + Supabase de Producción

**Files:**
- Create: `docs/superpowers/deploy.md`
- Create: `.env.example`

**Interfaces:**
- Consumes: everything built in Tasks 1–18.
- Produces: a live production URL — terminal task, no further consumers.

- [ ] **Step 1: Create a production Supabase project**

Use the Supabase dashboard (or `mcp__Supabase__create_project` if driving
this from an agent with that tool) to create the production project. Note
its project URL and anon key.

- [ ] **Step 2: Apply migrations to the production project**

```bash
npx supabase link --project-ref <production-project-ref>
npx supabase db push
```

- [ ] **Step 3: Create at least one real user account**

Use the Supabase dashboard's Authentication → Users → "Add user" (or
`supabase.auth.admin.createUser` via the service role key in a one-off
script) to create the first operario/supervisor login, since there is no
self-signup flow in this app (spec §4 — users are provisioned, not
self-registered).

- [ ] **Step 4: Document required environment variables**

Create `.env.example`:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

- [ ] **Step 5: Deploy to Vercel**

```bash
npx vercel link
npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
npx vercel --prod
```

- [ ] **Step 6: Write the deployment doc**

Create `docs/superpowers/deploy.md` describing: how to apply new migrations
(`npx supabase db push` after linking), how to add a new user (dashboard
steps from Step 3), and the Vercel project name/URL for future reference.

- [ ] **Step 7: Manual verification on a real phone and desktop browser**

Open the production URL on an Android or iOS phone, confirm the browser
offers "Add to Home Screen" / "Install app", complete one full chequeo end
to end (vehicle → checklist → a `corregir` item with a photo → product
usage), then confirm the same chequeo appears in `/reportes` from a
desktop browser logged in as a different user.

- [ ] **Step 8: Commit**

```bash
git add docs/superpowers/deploy.md .env.example
git commit -m "docs: add production deployment guide and env var template"
```

---

## Self-Review Notes

- **Spec coverage:** every §4 entity has a migration table (Task 2) and a
  domain function (Tasks 6, 7, 9, 11, 13); every §5 flow has a page (Tasks
  8–13, 15); every §6 case has a dedicated implementation (Task 9 photo
  retry, Task 7/11 validation, Task 11 atomic stock, Task 17 double-submit
  and draft persistence); §7 testing levels (unit/integration/manual/export)
  are each represented; §3 architecture (Next.js/Supabase/Vercel/PWA) is
  covered by Tasks 1–4 and 18–19.
- **Placeholder scan:** no task contains "TBD", "similar to Task N", or an
  undemonstrated "add validation" step — each step shows the literal code
  or command to run.
- **Type consistency:** `ChequeoItemInput`/`CrearChequeoInput`/`FallaInput`
  (Task 5) are the exact types every later domain function and component
  imports; `crearChequeo`, `crearFalla`, `registrarUsoProducto`,
  `registrarMantenimiento` keep consistent parameter names/order across
  their defining task and every calling task.
