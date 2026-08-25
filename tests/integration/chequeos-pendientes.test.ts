import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { iniciarChequeo, completarChecklistChequeo } from "@/lib/domain/chequeos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import {
  listarChequeosPendientes,
  listarUsosProductoDeChequeo,
} from "@/lib/domain/registroProductos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let usuarioId: string;
let usuarioEmail: string;
let lavadorId: string;
let encargadoId: string;
let productoId: string;
let puntoIds: string[];
const createdChequeoIds: string[] = [];

beforeAll(async () => {
  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `CP${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  usuarioEmail = `pendientes-${Date.now()}@lavado.test`;
  const { data: usuario } = await supabase.auth.admin.createUser({
    email: usuarioEmail,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: lavador } = await supabase
    .from("lavadores")
    .insert({ nombre: `Lavador CP ${Date.now()}` })
    .select()
    .single();
  lavadorId = lavador!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado CP ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto CP ${Date.now()}`, unidad_medida: "ml", stock_actual: 1000, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: puntos } = await supabase
    .from("puntos_checklist")
    .select("id")
    .order("orden", { ascending: true });
  puntoIds = puntos!.map((p) => p.id);
});

afterAll(async () => {
  for (const chequeoId of createdChequeoIds) {
    await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoId);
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
  if (productoId) await supabase.from("productos").delete().eq("id", productoId);
  if (vehiculoId) await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  if (lavadorId) await supabase.from("lavadores").delete().eq("id", lavadorId);
  if (encargadoId) await supabase.from("encargados").delete().eq("id", encargadoId);
  if (usuarioId) await supabase.auth.admin.deleteUser(usuarioId);
});

describe("listarChequeosPendientes", () => {
  it("includes a chequeo with zero checklist items and excludes one with a completed checklist", async () => {
    const pendienteId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(pendienteId);

    const completoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(completoId);
    await completarChecklistChequeo(
      supabase,
      completoId,
      usuarioId,
      puntoIds.map((puntoChecklistId) => ({
        puntoChecklistId,
        resultado: "excelente" as const,
      }))
    );

    const pendientes = await listarChequeosPendientes(supabase);

    expect(pendientes.some((p) => p.id === pendienteId)).toBe(true);
    expect(pendientes.some((p) => p.id === completoId)).toBe(false);
  });

  it("keeps an older pending chequeo visible even after several newer chequeos are completed", async () => {
    const pendienteId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(pendienteId);

    for (let i = 0; i < 5; i++) {
      const completoId = await iniciarChequeo(supabase, {
        vehiculoId,
        tipoServicio: "Lavado completo",
        registradoPor: usuarioId,
        lavadores: [lavadorId],
        encargadoId,
      });
      createdChequeoIds.push(completoId);
      await completarChecklistChequeo(
        supabase,
        completoId,
        usuarioId,
        puntoIds.map((puntoChecklistId) => ({
          puntoChecklistId,
          resultado: "excelente" as const,
        }))
      );
    }

    const pendientes = await listarChequeosPendientes(supabase);

    expect(pendientes.some((p) => p.id === pendienteId)).toBe(true);
  });
});

describe("listarUsosProductoDeChequeo", () => {
  it("returns each registered product usage row for the chequeo", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    await registrarUsoProducto(supabase, chequeoId, productoId, 5, usuarioId);
    await registrarUsoProducto(supabase, chequeoId, productoId, 3, usuarioId);

    const usos = await listarUsosProductoDeChequeo(supabase, chequeoId);

    expect(usos).toHaveLength(2);
    expect(usos[0].cantidad).toBe(5);
    expect(usos[1].cantidad).toBe(3);
    expect(usos[0].unidadMedida).toBe("ml");
    // registrado_por travels through the perfiles embed, so a real email
    // (not the @optimo.local synthetic one) comes back verbatim.
    expect(usos[0].registradoPorNombre).toBe(usuarioEmail);
  });

  it("returns an empty array when nothing has been registered", async () => {
    const chequeoId = await iniciarChequeo(supabase, {
      vehiculoId,
      tipoServicio: "Lavado completo",
      registradoPor: usuarioId,
      lavadores: [lavadorId],
      encargadoId,
    });
    createdChequeoIds.push(chequeoId);

    const usos = await listarUsosProductoDeChequeo(supabase, chequeoId);
    expect(usos).toEqual([]);
  });
});
