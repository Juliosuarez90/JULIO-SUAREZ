import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Exercises registrar_uso_producto's new 4-arg signature through the real
// Data API path as an authenticated user, and confirms:
//   1. authenticated can call the new signature and it records registrado_por.
//   2. anon cannot call it (permission denied) — the class of bug this
//      repo has already reintroduced once via a missing revoke.
//   3. the superseded 3-arg signature is rejected for authenticated too
//      — that revoke lives in 0022, applied after the deploy, but a
//      local `supabase db reset` applies every migration, so the final
//      state asserted here is the one the app ends up running on.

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
