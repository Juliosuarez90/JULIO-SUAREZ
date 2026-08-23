import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// This test exercises crear_chequeo through the real Data API path (RPC over
// PostgREST) as an authenticated user, not via direct SQL as a superuser.
// It exists to cover two things:
//   1. That `authenticated` actually has EXECUTE on crear_chequeo (and the
//      underlying tables have the right grants) — a direct SQL check as
//      postgres would trivially pass regardless of grants and would not
//      catch a missing GRANT.
//   2. The spec-critical rule: a chequeo_item marked "corregir" must always
//      produce a linked fallas row with a non-blank descripcion, and the
//      RPC must reject a "corregir" item with a blank descripcion_falla.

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

const TEST_EMAIL = `test-crear-chequeo-${Date.now()}@example.com`;
const TEST_PASSWORD = "test-password-123456";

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
      storageKey: "test-crear-chequeo-signin",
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
      storageKey: "test-crear-chequeo-authed",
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

describe("crear_chequeo RPC via the authenticated Data API path", () => {
  it("creates a linked fallas row when a checklist item is marked corregir with a description", async () => {
    const descripcion = "Vidrio delantero rayado";

    const { data: chequeoId, error: rpcError } = await authClient.rpc(
      "crear_chequeo",
      {
        p_vehiculo_id: testVehiculoId,
        p_tipo_servicio: "completo",
        p_registrado_por: testUserId,
        p_lavadores: [testLavadorId],
        p_encargado_id: testEncargadoId,
        p_items: [
          {
            punto_checklist_id: testPuntoId,
            resultado: "corregir",
            nota_pertenencias: null,
            descripcion_falla: descripcion,
          },
        ],
      }
    );

    expect(rpcError).toBeNull();
    expect(chequeoId).toBeTruthy();
    createdChequeoIds.push(chequeoId as unknown as string);

    const { data: item, error: itemError } = await authClient
      .from("chequeo_items")
      .select("id, resultado")
      .eq("chequeo_id", chequeoId as unknown as string)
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
    const { data, error } = await authClient.rpc("crear_chequeo", {
      p_vehiculo_id: testVehiculoId,
      p_tipo_servicio: "completo",
      p_registrado_por: testUserId,
      p_lavadores: [testLavadorId],
      p_encargado_id: testEncargadoId,
      p_items: [
        {
          punto_checklist_id: testPuntoId,
          resultado: "corregir",
          nota_pertenencias: null,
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

  it("rejects a chequeo with an empty p_items array", async () => {
    // Without this guard the RPC happily creates a chequeo row with zero
    // checklist items: a wash recorded as inspected that was never actually
    // inspected, and to which no falla could ever be attached.
    const { data, error } = await authClient.rpc("crear_chequeo", {
      p_vehiculo_id: testVehiculoId,
      p_tipo_servicio: "completo",
      p_registrado_por: testUserId,
      p_lavadores: [testLavadorId],
      p_encargado_id: testEncargadoId,
      p_items: [],
    });

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toContain("Debe evaluar al menos un punto del checklist");
  });
});
