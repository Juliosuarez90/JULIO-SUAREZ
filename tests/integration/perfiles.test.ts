import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_TEST_URL!;
const serviceRoleKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;

const supabase = createClient(url, serviceRoleKey);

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

// This block exercises the perfiles RLS write boundary through the real Data
// API path (PostgREST as an authenticated, non-master user), not via direct
// SQL as a superuser. A direct SQL check as postgres would trivially pass
// regardless of grants and would not catch a missing/incorrect policy — see
// crear-chequeo-fallas.test.ts for the same rationale applied to the
// crear_chequeo RPC. This is the test that actually proves a non-master user
// cannot self-promote to master via the API, which is the security property
// later tasks (10, 11) depend on.
describe("perfiles — RLS write boundary via la Data API autenticada", () => {
  const adminClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let authClient: SupabaseClient;
  let testUserId: string;

  const TEST_EMAIL = `perfil-rls-test-${Date.now()}@lavado.test`;
  const TEST_PASSWORD = "clave-segura-123";

  beforeAll(async () => {
    const { data: userData, error: userError } = await adminClient.auth.admin.createUser({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      email_confirm: true,
    });
    if (userError) throw userError;
    testUserId = userData.user!.id;

    const anonClientForSignIn = createClient(url, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        storageKey: "test-perfil-rls-signin",
      },
    });
    const { data: signInData, error: signInError } = await anonClientForSignIn.auth.signInWithPassword({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });
    if (signInError) throw signInError;

    authClient = createClient(url, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        storageKey: "test-perfil-rls-authed",
      },
      global: {
        headers: {
          Authorization: `Bearer ${signInData.session!.access_token}`,
        },
      },
    });
  });

  afterAll(async () => {
    if (testUserId) {
      await adminClient.auth.admin.deleteUser(testUserId);
    }
  });

  it("un usuario autenticado puede leer su propio perfil (es_master en false)", async () => {
    const { data, error } = await authClient
      .from("perfiles")
      .select("es_master")
      .eq("id", testUserId)
      .single();

    expect(error).toBeNull();
    expect(data?.es_master).toBe(false);
  });

  it("un usuario autenticado no puede auto-promoverse a master vía la API", async () => {
    // `perfiles` was never GRANTed UPDATE for `authenticated` (only SELECT —
    // see 0011_perfiles_master.sql), so Postgres denies this at the grant
    // level before RLS is even consulted. Empirically confirmed locally:
    // PostgREST returns a 42501 "permission denied for table perfiles"
    // error, not a silent zero-rows-affected success. What actually matters
    // is that the row in the database is unchanged, asserted below via the
    // service_role client.
    const { data, error } = await authClient
      .from("perfiles")
      .update({ es_master: true })
      .eq("id", testUserId)
      .select();

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.code).toBe("42501");

    const { data: perfil, error: perfilError } = await adminClient
      .from("perfiles")
      .select("es_master")
      .eq("id", testUserId)
      .single();

    expect(perfilError).toBeNull();
    expect(perfil?.es_master).toBe(false);
  });
});
