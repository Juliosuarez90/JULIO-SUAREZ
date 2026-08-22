import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearChequeo } from "@/lib/domain/chequeos";
import { rankingFallasPorLavador, productosBajoStockMinimo } from "@/lib/domain/reportes";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let lavadorA: string;
let lavadorB: string;
let vehiculoId: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: userA } = await supabase.auth.admin.createUser({
    email: `lavador-a-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  lavadorA = userA!.user!.id;

  const { data: userB } = await supabase.auth.admin.createUser({
    email: `lavador-b-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  lavadorB = userB!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `RPT-${Date.now()}`, marca_modelo: "Toyota Corolla", tipo: "carro" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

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
  if (lavadorA) {
    await supabase.auth.admin.deleteUser(lavadorA);
  }
  if (lavadorB) {
    await supabase.auth.admin.deleteUser(lavadorB);
  }
});

describe("rankingFallasPorLavador", () => {
  it("counts one failure per lavador when they worked together on the same chequeo", async () => {
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: lavadorA,
      lavadores: [lavadorA, lavadorB],
      items: puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i === 0 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i === 0 ? "Retrovisor izquierdo roto" : undefined,
      })),
    });
    createdChequeoIds.push(chequeoId);

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    const entradaA = ranking.find((r) => r.usuarioId === lavadorA);
    const entradaB = ranking.find((r) => r.usuarioId === lavadorB);
    expect(entradaA?.totalFallas).toBe(1);
    expect(entradaB?.totalFallas).toBe(1);
  });
});

describe("productosBajoStockMinimo", () => {
  let productoBajoId: string;
  let productoOkId: string;
  const sufijo = Date.now();

  beforeAll(async () => {
    const { data: productoBajo } = await supabase
      .from("productos")
      .insert({
        nombre: `Cera bajo stock ${sufijo}`,
        unidad_medida: "litros",
        stock_actual: 2,
        stock_minimo: 5,
      })
      .select()
      .single();
    productoBajoId = productoBajo!.id;

    const { data: productoOk } = await supabase
      .from("productos")
      .insert({
        nombre: `Cera stock suficiente ${sufijo}`,
        unidad_medida: "litros",
        stock_actual: 50,
        stock_minimo: 5,
      })
      .select()
      .single();
    productoOkId = productoOk!.id;
  });

  afterAll(async () => {
    if (productoBajoId) {
      await supabase.from("productos").delete().eq("id", productoBajoId);
    }
    if (productoOkId) {
      await supabase.from("productos").delete().eq("id", productoOkId);
    }
  });

  it("returns only active products whose stock is at or below the minimum", async () => {
    const resultado = await productosBajoStockMinimo(supabase);

    const bajo = resultado.find((p) => p.id === productoBajoId);
    const ok = resultado.find((p) => p.id === productoOkId);

    expect(bajo).toBeDefined();
    expect(bajo?.stockActual).toBe(2);
    expect(bajo?.stockMinimo).toBe(5);
    expect(ok).toBeUndefined();
  });
});
