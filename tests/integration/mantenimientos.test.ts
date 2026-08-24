import { describe, it, expect, beforeAll, afterAll } from "vitest";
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
const createdMantenimientoIds: string[] = [];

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
    .insert({ placa: `MN${Date.now()}`, marca_modelo: "Nissan Frontier", tipo: "camioneta" })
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

afterAll(async () => {
  if (createdMantenimientoIds.length > 0) {
    await supabase.from("mantenimientos_equipo").delete().in("id", createdMantenimientoIds);
  }
  if (fallaId) {
    await supabase.from("fallas").delete().eq("id", fallaId);
  }
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
  if (equipoId) {
    await supabase.from("equipos").delete().eq("id", equipoId);
  }
  if (usuarioId) {
    await supabase.auth.admin.deleteUser(usuarioId);
  }
});

describe("registrarMantenimiento", () => {
  it("records the maintenance and resolves the linked falla", async () => {
    const mantenimientoId = await registrarMantenimiento(supabase, {
      equipoId,
      descripcion: "Se cambió el empaque de la bomba",
      realizadoPor: usuarioId,
      fallaId,
    });
    createdMantenimientoIds.push(mantenimientoId);

    const { data: mantenimientos } = await supabase
      .from("mantenimientos_equipo")
      .select("descripcion")
      .eq("equipo_id", equipoId);
    expect(mantenimientos).toHaveLength(1);

    const { data: falla } = await supabase.from("fallas").select("estado").eq("id", fallaId).single();
    expect(falla?.estado).toBe("resuelta");
  });
});
