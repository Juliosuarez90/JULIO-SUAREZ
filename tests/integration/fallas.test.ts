import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearFalla } from "@/lib/domain/fallas";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let usuarioId: string;
let vehiculoId: string;
const createdFallaIds: string[] = [];

beforeAll(async () => {
  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `reportero-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `XY${Date.now()}`, marca_modelo: "Ford Ranger", tipo: "camioneta" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;
});

afterAll(async () => {
  if (createdFallaIds.length > 0) {
    await supabase.from("fallas").delete().in("id", createdFallaIds);
  }
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
  if (usuarioId) {
    await supabase.auth.admin.deleteUser(usuarioId);
  }
});

describe("crearFalla", () => {
  it("rejects a falla with an empty description", async () => {
    await expect(
      crearFalla(supabase, {
        descripcion: "",
        chequeoItemId: null,
        chequeoId: null,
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
        chequeoId: null,
        vehiculoId,
        equipoId: null,
        productoId: null,
      },
      usuarioId
    );
    createdFallaIds.push(fallaId);

    const { data } = await supabase.from("fallas").select("estado").eq("id", fallaId).single();
    expect(data?.estado).toBe("abierta");
  });
});
