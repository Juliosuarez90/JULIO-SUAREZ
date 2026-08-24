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

describe("iniciar_chequeo / completar_checklist_chequeo RPCs reject anonymous callers", () => {
  it("rejects iniciar_chequeo called with only the anon key (no session)", async () => {
    const plainAnonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await plainAnonClient.rpc("iniciar_chequeo", {
      p_vehiculo_id: testVehiculoId,
      p_tipo_servicio: "completo",
      p_registrado_por: testUserId,
      p_lavadores: [testLavadorId],
      p_encargado_id: testEncargadoId,
    });

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toMatch(/permission denied/i);
  });

  it("rejects completar_checklist_chequeo called with only the anon key (no session)", async () => {
    const chequeoId = await iniciarChequeoRpc();

    const plainAnonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await plainAnonClient.rpc("completar_checklist_chequeo", {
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
    expect(error!.message).toMatch(/permission denied/i);
  });
});
