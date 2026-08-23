import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearChequeo } from "@/lib/domain/chequeos";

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

describe("crearChequeo", () => {
  it("creates a chequeo with its lavadores and 14 checklist items", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
      items: puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      })),
    });

    expect(chequeoId).toBeTruthy();
    createdChequeoIds.push(chequeoId);

    const { data: items } = await supabase
      .from("chequeo_items")
      .select("id")
      .eq("chequeo_id", chequeoId);
    expect(items).toHaveLength(14);

    const { data: lavadores } = await supabase
      .from("chequeo_lavadores")
      .select("lavador_id")
      .eq("chequeo_id", chequeoId);
    expect(lavadores).toEqual([{ lavador_id: lavadorId }]);
  });

  it("rejects a chequeo with zero lavadores before calling the database", async () => {
    await expect(
      crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: "Lavado completo",
        registradoPor: usuarioId,
        lavadores: [],
        encargadoId,
        items: puntoIds.map((puntoChecklistId) => ({
          puntoChecklistId,
          resultado: "excelente" as const,
        })),
      })
    ).rejects.toThrow(/al menos un lavador/i);
  });
});
