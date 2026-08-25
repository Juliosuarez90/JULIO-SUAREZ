import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
import { crearFalla } from "@/lib/domain/fallas";
import { historialLavador } from "@/lib/domain/reportes";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let encargadoId: string;
let lavadorA: string;
let lavadorB: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `HL${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `historial-lavador-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado HL ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: lavA } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador HL-A ${Date.now()}` })
    .select()
    .single();
  lavadorA = lavA!.id;

  const { data: lavB } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador HL-B ${Date.now()}` })
    .select()
    .single();
  lavadorB = lavB!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

afterAll(async () => {
  for (const chequeoId of createdChequeoIds) {
    // By chequeo_id, which now covers both the checklist-born fallas and
    // the ones added afterwards (0021_fallas_chequeo_id.sql).
    await supabase.from("fallas").delete().eq("chequeo_id", chequeoId);
    await supabase.from("chequeos").delete().eq("id", chequeoId);
  }
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
  if (lavadorA) await supabase.from("lavadores").delete().eq("id", lavadorA);
  if (lavadorB) await supabase.from("lavadores").delete().eq("id", lavadorB);
  if (usuarioId) await supabase.auth.admin.deleteUser(usuarioId);
});

describe("historialLavador", () => {
  it("only returns the given lavador's own chequeos and fallas, with a matching totalChequeos", async () => {
    const chequeoA = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorA],
      encargadoId,
    });
    createdChequeoIds.push(chequeoA);
    await completarChecklistChequeo(
      supabase,
      chequeoA,
      usuarioId,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i === 0 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i === 0 ? "Falla de prueba lavador A" : undefined,
      }))
    );

    const chequeoB = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado básico",
      registradoPor: usuarioId,
      lavadores: [lavadorB],
      encargadoId,
    });
    createdChequeoIds.push(chequeoB);
    await completarChecklistChequeo(
      supabase,
      chequeoB,
      usuarioId,
      puntoIds.map((puntoChecklistId) => ({ puntoChecklistId, resultado: "excelente" as const }))
    );

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const historialA = await historialLavador(supabase, lavadorA, desde, hasta);
    expect(historialA.totalChequeos).toBe(1);
    expect(historialA.chequeos.some((c) => c.id === chequeoA)).toBe(true);
    expect(historialA.chequeos.some((c) => c.id === chequeoB)).toBe(false);
    expect(historialA.fallas.some((f) => f.descripcion === "Falla de prueba lavador A")).toBe(true);

    const historialB = await historialLavador(supabase, lavadorB, desde, hasta);
    expect(historialB.totalChequeos).toBe(1);
    expect(historialB.chequeos.some((c) => c.id === chequeoB)).toBe(true);
    expect(historialB.chequeos.some((c) => c.id === chequeoA)).toBe(false);
    expect(historialB.fallas).toHaveLength(0);
  });

  it("includes a falla added to the chequeo after the checklist was closed", async () => {
    // The owner's case: chequeo B came out all "Excelente", and the damage
    // only turns up a day later. It has no chequeo_item, so it is only
    // reachable through fallas.chequeo_id.
    const chequeoB = createdChequeoIds[1];

    await crearFalla(
      supabase,
      {
        descripcion: "Rayón reportado por el cliente al día siguiente",
        chequeoItemId: null,
        chequeoId: chequeoB,
        vehiculoId,
        equipoId: null,
        productoId: null,
      },
      usuarioId
    );

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const historialB = await historialLavador(supabase, lavadorB, desde, hasta);
    expect(historialB.fallas).toHaveLength(1);
    expect(historialB.fallas[0].descripcion).toBe(
      "Rayón reportado por el cliente al día siguiente"
    );
  });

  it("returns zero chequeos for a lavador with no history", async () => {
    const { data: lavSolo } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador HL-Solo ${Date.now()}` })
      .select()
      .single();

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const historial = await historialLavador(supabase, lavSolo!.id, desde, hasta);

    expect(historial).toEqual({ totalChequeos: 0, chequeos: [], fallas: [] });

    await supabase.from("lavadores").delete().eq("id", lavSolo!.id);
  });
});
