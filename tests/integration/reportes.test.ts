import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
import {
  rankingFallasPorLavador,
  productosBajoStockMinimo,
  totalesProductosUsados,
  rankingExcelenciaPorLavador,
  historialChequeos,
} from "@/lib/domain/reportes";
import { registrarUsoProducto } from "@/lib/domain/productos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let lavadorA: string;
let lavadorB: string;
let lavadorC: string;
let lavadorD: string;
let registradorId: string;
let encargadoId: string;
let vehiculoId: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: registrador } = await supabase.auth.admin.createUser({
    email: `registrador-rpt-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  registradorId = registrador!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado RPT ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: lavA } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador A ${Date.now()}` })
    .select()
    .single();
  lavadorA = lavA!.id;

  const { data: lavB } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador B ${Date.now()}` })
    .select()
    .single();
  lavadorB = lavB!.id;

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
    // Also by chequeo_id: a falla added after the checklist has no
    // chequeo_item, and its FK to chequeos blocks the delete below.
    await supabase.from("fallas").delete().eq("chequeo_id", chequeoId);
    await supabase.from("chequeos").delete().eq("id", chequeoId);
  }
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
  if (lavadorA) {
    await supabase.from("lavadores").delete().eq("id", lavadorA);
  }
  if (lavadorB) {
    await supabase.from("lavadores").delete().eq("id", lavadorB);
  }
  // Deleted here, not in the nested describe's afterAll: a nested afterAll
  // runs before this one, i.e. while the chequeos (and the chequeo_lavadores
  // rows referencing these lavadores) still exist, so the delete would fail
  // and leak the row. By the time we get here the outer loop above has
  // already deleted those chequeos, cascading away the chequeo_lavadores
  // rows, so this delete succeeds.
  if (lavadorC) {
    await supabase.from("lavadores").delete().eq("id", lavadorC);
  }
  if (lavadorD) {
    await supabase.from("lavadores").delete().eq("id", lavadorD);
  }
  if (encargadoId) {
    await supabase.from("encargados").delete().eq("id", encargadoId);
  }
  if (registradorId) {
    await supabase.auth.admin.deleteUser(registradorId);
  }
});

describe("rankingFallasPorLavador", () => {
  it("counts one failure per lavador when they worked together on the same chequeo", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorA, lavadorB],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      registradorId,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i === 0 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i === 0 ? "Retrovisor izquierdo roto" : undefined,
      }))
    );

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    const entradaA = ranking.find((r) => r.lavadorId === lavadorA);
    const entradaB = ranking.find((r) => r.lavadorId === lavadorB);
    expect(entradaA?.total).toBe(1);
    expect(entradaB?.total).toBe(1);
  });
});

describe("rankingFallasPorLavador with several corregir items on one chequeo", () => {
  // Deliberately uses its own pair of lavadores (declared at module scope and
  // torn down in the outer afterAll): the ranking is computed over every falla
  // in the window, so reusing lavadorA/lavadorB would change the totals
  // asserted by the test above depending on execution order.
  beforeAll(async () => {
    const { data: lavC } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador C ${Date.now()}` })
      .select()
      .single();
    lavadorC = lavC!.id;

    const { data: lavD } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador D ${Date.now()}` })
      .select()
      .single();
    lavadorD = lavD!.id;
  });

  it("counts one failure per corregir item for every lavador on that chequeo", async () => {
    // Two points marked "corregir" on a single chequeo produce two `fallas`
    // rows, and each falla contributes +1 to every lavador who worked that
    // chequeo — so two shared lavadores each end up at 2, not 1. This is the
    // intended reading of "one failure per lavador per corregir item"; the
    // test exists to pin the behaviour down, since it was previously untested
    // and the spec was ambiguous about it.
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId,
      lavadores: [lavadorC, lavadorD],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      registradorId,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i < 2 ? ("corregir" as const) : ("excelente" as const),
        descripcionFalla: i < 2 ? `Falla registrada en el punto ${i + 1}` : undefined,
      }))
    );

    const ranking = await rankingFallasPorLavador(supabase, null, null);

    expect(ranking.find((r) => r.lavadorId === lavadorC)?.total).toBe(2);
    expect(ranking.find((r) => r.lavadorId === lavadorD)?.total).toBe(2);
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

describe("totalesProductosUsados", () => {
  let productoId: string;
  let vehiculoId: string;
  let usuarioId: string;
  let chequeoId: string;
  let encargadoIdLocal: string;

  beforeAll(async () => {
    const { data: producto } = await supabase
      .from("productos")
      .insert({ nombre: `Totales RP ${Date.now()}`, unidad_medida: "ml", stock_actual: 1000, stock_minimo: 0 })
      .select()
      .single();
    productoId = producto!.id;

    const { data: vehiculo } = await supabase
      .from("vehiculos")
      .insert({ placa: `TP${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
      .select()
      .single();
    vehiculoId = vehiculo!.id;

    const { data: usuario } = await supabase.auth.admin.createUser({
      email: `totales-productos-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    usuarioId = usuario!.user!.id;

    const { data: encargadoLocal } = await supabase
      .from("encargados")
      .insert({ nombre: `Encargado TP ${Date.now()}` })
      .select()
      .single();
    encargadoIdLocal = encargadoLocal!.id;

    const { data: chequeo } = await supabase
      .from("chequeos")
      .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, encargado_id: encargadoIdLocal })
      .select()
      .single();
    chequeoId = chequeo!.id;

    await registrarUsoProducto(supabase, chequeoId, productoId, 30, usuarioId);
    await registrarUsoProducto(supabase, chequeoId, productoId, 20, usuarioId);
  });

  afterAll(async () => {
    await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoId);
    await supabase.from("chequeos").delete().eq("id", chequeoId);
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
    await supabase.from("productos").delete().eq("id", productoId);
    await supabase.from("encargados").delete().eq("id", encargadoIdLocal);
    await supabase.auth.admin.deleteUser(usuarioId);
  });

  it("suma la cantidad usada por producto dentro de la ventana de fechas", async () => {
    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const totales = await totalesProductosUsados(supabase, desde, hasta);
    const entrada = totales.find((t) => t.productoId === productoId);

    expect(entrada).toBeDefined();
    expect(entrada!.total).toBe(50);
    expect(entrada!.unidadMedida).toBe("ml");
  });

  it("excluye usos fuera de la ventana de fechas", async () => {
    const desde = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const totales = await totalesProductosUsados(supabase, desde, hasta);
    expect(totales.find((t) => t.productoId === productoId)).toBeUndefined();
  });
});

describe("rankingExcelenciaPorLavador", () => {
  let lavadorE: string;
  let lavadorF: string;
  let registradorId2: string;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const { data: lavE } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador E ${Date.now()}` })
      .select()
      .single();
    lavadorE = lavE!.id;

    const { data: lavF } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador F ${Date.now()}` })
      .select()
      .single();
    lavadorF = lavF!.id;

    const { data: registrador } = await supabase.auth.admin.createUser({
      email: `registrador-exc-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    registradorId2 = registrador!.user!.id;
  });

  afterAll(async () => {
    for (const id of createdIds) {
      const { data: items } = await supabase
        .from("chequeo_items")
        .select("id")
        .eq("chequeo_id", id);
      const itemIds = (items ?? []).map((i) => i.id);
      if (itemIds.length > 0) {
        await supabase.from("fallas").delete().in("chequeo_item_id", itemIds);
      }
      await supabase.from("chequeos").delete().eq("id", id);
    }
    if (lavadorE) await supabase.from("lavadores").delete().eq("id", lavadorE);
    if (lavadorF) await supabase.from("lavadores").delete().eq("id", lavadorF);
    if (registradorId2) await supabase.auth.admin.deleteUser(registradorId2);
  });

  it("cuenta un excelente por cada lavador del chequeo, sumando entre varios puntos", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: registradorId2,
      lavadores: [lavadorE, lavadorF],
      encargadoId,
    });
    createdIds.push(chequeoId);

    await completarChecklistChequeo(
      supabase,
      chequeoId,
      registradorId2,
      puntoIds.map((puntoChecklistId, i) => ({
        puntoChecklistId,
        resultado: i < 3 ? ("excelente" as const) : ("corregir" as const),
        descripcionFalla: i < 3 ? undefined : `Falla en punto ${i + 1}`,
      }))
    );

    const ranking = await rankingExcelenciaPorLavador(supabase, null, null);

    expect(ranking.find((r) => r.lavadorId === lavadorE)?.total).toBe(3);
    expect(ranking.find((r) => r.lavadorId === lavadorF)?.total).toBe(3);
  });
});

describe("historialChequeos", () => {
  let vehiculoHist: string;
  let registradorHist: string;
  let lavadorHist1: string;
  let lavadorHist2: string;
  let encargadoHist: string;
  let productoHist: string;
  let chequeoHistId: string;

  beforeAll(async () => {
    const { data: vehiculo } = await supabase
      .from("vehiculos")
      .insert({ placa: `HIST${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
      .select()
      .single();
    vehiculoHist = vehiculo!.id;

    const { data: registrador } = await supabase.auth.admin.createUser({
      email: `registrador-hist-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    registradorHist = registrador!.user!.id;

    const { data: lav1 } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador Hist1 ${Date.now()}` })
      .select()
      .single();
    lavadorHist1 = lav1!.id;

    const { data: lav2 } = await supabase
      .from("lavadores")
      .insert({ nombre: `Lavador Hist2 ${Date.now()}` })
      .select()
      .single();
    lavadorHist2 = lav2!.id;

    const { data: encargado } = await supabase
      .from("encargados")
      .insert({ nombre: `Encargado Hist ${Date.now()}` })
      .select()
      .single();
    encargadoHist = encargado!.id;

    const { data: producto } = await supabase
      .from("productos")
      .insert({ nombre: `Producto Hist ${Date.now()}`, unidad_medida: "ml", stock_actual: 1000, stock_minimo: 0 })
      .select()
      .single();
    productoHist = producto!.id;

    chequeoHistId = await iniciarChequeo(supabase, {
      vehiculoId: vehiculoHist,
      tipoServicio: "Lavado premium",
      registradoPor: registradorHist,
      lavadores: [lavadorHist1, lavadorHist2],
      encargadoId: encargadoHist,
    });

    await completarChecklistChequeo(
      supabase,
      chequeoHistId,
      registradorHist,
      puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      }))
    );

    await registrarUsoProducto(supabase, chequeoHistId, productoHist, 15, registradorHist);
  });

  afterAll(async () => {
    await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoHistId);
    await supabase.from("chequeos").delete().eq("id", chequeoHistId);
    if (vehiculoHist) await supabase.from("vehiculos").delete().eq("id", vehiculoHist);
    if (lavadorHist1) await supabase.from("lavadores").delete().eq("id", lavadorHist1);
    if (lavadorHist2) await supabase.from("lavadores").delete().eq("id", lavadorHist2);
    if (encargadoHist) await supabase.from("encargados").delete().eq("id", encargadoHist);
    if (productoHist) await supabase.from("productos").delete().eq("id", productoHist);
    if (registradorHist) await supabase.auth.admin.deleteUser(registradorHist);
  });

  it("trae vehículo, encargado, lavadores, y productos usados de cada chequeo en el rango", async () => {
    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const historial = await historialChequeos(supabase, desde, hasta);
    const fila = historial.find((h) => h.id === chequeoHistId);

    expect(fila).toBeDefined();
    expect(fila!.tipoServicio).toBe("Lavado premium");
    expect(fila!.vehiculo.placa).toContain("HIST");
    expect(fila!.encargadoNombre).toContain("Encargado Hist");
    expect(fila!.lavadoresNombres).toHaveLength(2);
    expect(fila!.lavadoresNombres.some((n) => n.includes("Lavador Hist1"))).toBe(true);
    expect(fila!.lavadoresNombres.some((n) => n.includes("Lavador Hist2"))).toBe(true);
    expect(fila!.productos).toHaveLength(1);
    expect(fila!.productos[0].cantidad).toBe(15);
    expect(fila!.productos[0].unidadMedida).toBe("ml");
  });

  it("excluye chequeos fuera del rango de fechas", async () => {
    const desde = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const historial = await historialChequeos(supabase, desde, hasta);
    expect(historial.find((h) => h.id === chequeoHistId)).toBeUndefined();
  });
});
