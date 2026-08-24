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
let encargadoId: string;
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

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado LR ${Date.now()}` })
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
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (lavadorId) await supabase.from("lavadores").delete().eq("id", lavadorId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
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
      encargadoId,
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
