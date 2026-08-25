import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
import { crearFalla, actualizarFalla, listarFallasDeChequeo } from "@/lib/domain/fallas";
import { rankingFallasPorLavador } from "@/lib/domain/reportes";

// A falla is not always visible while the checklist is filled in: the
// client sends photos days later, or the damage goes unnoticed at the
// counter. These tests cover that path end to end — a falla attached to a
// chequeo after the fact must show up in the chequeo's falla list AND count
// for its lavadores in the ranking, without touching the 14 points as they
// were recorded that day.

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let registradorId: string;
let encargadoId: string;
let lavadorId: string;
let vehiculoId: string;
let puntoIds: string[];
let chequeoId: string;
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: registrador } = await supabase.auth.admin.createUser({
    email: `registrador-fdc-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  registradorId = registrador!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado FDC ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: lavador } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador FDC ${Date.now()}` })
    .select()
    .single();
  lavadorId = lavador!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `FDC-${Date.now()}`, marca_modelo: "Toyota Corolla", tipo: "carro" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);

  chequeoId = await iniciarChequeo(supabase, {
    vehiculoId,
    tipoServicio: "Lavado completo",
    registradoPor: registradorId,
    lavadores: [lavadorId],
    encargadoId,
  });
  createdChequeoIds.push(chequeoId);

  // Everything came out Excelente that day — exactly the case the owner
  // described: nothing was flagged, and the falla surfaces later.
  await completarChecklistChequeo(
    supabase,
    chequeoId,
    registradorId,
    puntoIds.map((puntoChecklistId) => ({
      puntoChecklistId,
      resultado: "excelente" as const,
    }))
  );
});

afterAll(async () => {
  for (const id of createdChequeoIds) {
    // Delete by chequeo_id, not only by chequeo_item_id: a falla added
    // after the checklist has no chequeo_item, and its FK to chequeos
    // would block the chequeo delete below.
    await supabase.from("fallas").delete().eq("chequeo_id", id);
    await supabase.from("chequeos").delete().eq("id", id);
  }
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (lavadorId) await supabase.from("lavadores").delete().eq("id", lavadorId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
  if (registradorId) await supabase.auth.admin.deleteUser(registradorId);
});

describe("falla agregada a un chequeo ya cerrado", () => {
  it("queda ligada al chequeo sin punto de checklist", async () => {
    const fallaId = await crearFalla(
      supabase,
      {
        descripcion: "El cliente mandó fotos de un rayón en el guardafangos",
        chequeoItemId: null,
        chequeoId,
        vehiculoId,
        equipoId: null,
        productoId: null,
      },
      registradorId
    );

    const { data } = await supabase
      .from("fallas")
      .select("chequeo_id, chequeo_item_id")
      .eq("id", fallaId)
      .single();
    expect(data?.chequeo_id).toBe(chequeoId);
    expect(data?.chequeo_item_id).toBeNull();

    const fallas = await listarFallasDeChequeo(supabase, chequeoId);
    expect(fallas).toHaveLength(1);
    expect(fallas[0].id).toBe(fallaId);
    expect(fallas[0].puntoChecklist).toBeNull();
  });

  it("no reescribe el checklist original", async () => {
    const { data: items } = await supabase
      .from("chequeo_items")
      .select("resultado")
      .eq("chequeo_id", chequeoId);
    expect(items).toHaveLength(14);
    expect(items!.every((i) => i.resultado === "excelente")).toBe(true);
  });

  it("cuenta para los lavadores de ese chequeo en el ranking", async () => {
    const ranking = await rankingFallasPorLavador(supabase, null, null);
    const fila = ranking.find((r) => r.lavadorId === lavadorId);
    expect(fila?.total).toBe(1);
  });
});

describe("actualizarFalla", () => {
  it("corrige la descripción de una falla ya registrada", async () => {
    const [falla] = await listarFallasDeChequeo(supabase, chequeoId);

    await actualizarFalla(supabase, falla.id, "  Rayón profundo en el guardafangos trasero  ");

    const { data } = await supabase
      .from("fallas")
      .select("descripcion")
      .eq("id", falla.id)
      .single();
    expect(data?.descripcion).toBe("Rayón profundo en el guardafangos trasero");
  });

  it("rechaza una descripción vacía", async () => {
    const [falla] = await listarFallasDeChequeo(supabase, chequeoId);

    await expect(actualizarFalla(supabase, falla.id, "   ")).rejects.toThrow(/descripción/i);
  });
});
