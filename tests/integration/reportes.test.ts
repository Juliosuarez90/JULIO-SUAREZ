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
let lavadorC: string;
let lavadorD: string;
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
  // Deleted here, not in the nested describe's afterAll: a nested afterAll
  // runs before this one, i.e. while the chequeos that reference these users
  // via registrado_por still exist, so the delete fails and leaks the user.
  if (lavadorC) {
    await supabase.auth.admin.deleteUser(lavadorC);
  }
  if (lavadorD) {
    await supabase.auth.admin.deleteUser(lavadorD);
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

describe("rankingFallasPorLavador with several corregir items on one chequeo", () => {
  // Deliberately uses its own pair of lavadores (declared at module scope and
  // torn down in the outer afterAll): the ranking is computed over every falla
  // in the window, so reusing lavadorA/lavadorB would change the totals
  // asserted by the test above depending on execution order.
  beforeAll(async () => {
    const { data: userC } = await supabase.auth.admin.createUser({
      email: `lavador-c-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    lavadorC = userC!.user!.id;

    const { data: userD } = await supabase.auth.admin.createUser({
      email: `lavador-d-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    lavadorD = userD!.user!.id;
  });

  it("counts one failure per corregir item for every lavador on that chequeo", async () => {
    // Two points marked "corregir" on a single chequeo produce two `fallas`
    // rows, and each falla contributes +1 to every lavador who worked that
    // chequeo — so two shared lavadores each end up at 2, not 1. This is the
    // intended reading of "one failure per lavador per corregir item"; the
    // test exists to pin the behaviour down, since it was previously untested
    // and the spec was ambiguous about it.
    const chequeoId = await crearChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: lavadorC,
      lavadores: [lavadorC, lavadorD],
      items: puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i < 2 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i < 2 ? `Falla registrada en el punto ${i + 1}` : undefined,
      })),
    });
    createdChequeoIds.push(chequeoId);

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    expect(ranking.find((r) => r.usuarioId === lavadorC)?.totalFallas).toBe(2);
    expect(ranking.find((r) => r.usuarioId === lavadorD)?.totalFallas).toBe(2);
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
