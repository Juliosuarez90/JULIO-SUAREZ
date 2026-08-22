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
