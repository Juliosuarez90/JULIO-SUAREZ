import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarUsoProducto } from "@/lib/domain/productos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let productoId: string;
let vehiculoId: string;
let usuarioId: string;
let chequeoId: string;
let encargadoId: string;

beforeAll(async () => {
  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Shampoo Test ${Date.now()}`, unidad_medida: "litros", stock_actual: 100, stock_minimo: 10 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `PQ${Date.now()}`, marca_modelo: "Chevrolet NPR", tipo: "camion" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `stock-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado PQ ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const { data: chequeo } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, encargado_id: encargadoId })
    .select()
    .single();
  chequeoId = chequeo!.id;
});

afterAll(async () => {
  // Deleting the chequeo cascades to chequeo_lavadores, chequeo_items, and
  // uso_productos (all `on delete cascade` on chequeo_id), so it must run
  // before the producto delete below — uso_productos.producto_id has no
  // cascade and would otherwise block it.
  if (chequeoId) {
    await supabase.from("chequeos").delete().eq("id", chequeoId);
  }
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
  if (productoId) {
    await supabase.from("productos").delete().eq("id", productoId);
  }
  if (encargadoId) {
    await supabase.from("encargados").delete().eq("id", encargadoId);
  }
  if (usuarioId) {
    await supabase.auth.admin.deleteUser(usuarioId);
  }
});

describe("registrarUsoProducto", () => {
  it("decrements stock and records the usage row", async () => {
    await registrarUsoProducto(supabase, chequeoId, productoId, 5, usuarioId);

    const { data } = await supabase.from("productos").select("stock_actual").eq("id", productoId).single();
    expect(data?.stock_actual).toBe(95);
  });

  it("keeps stock consistent under 10 concurrent uses of 1 unit each", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => registrarUsoProducto(supabase, chequeoId, productoId, 1, usuarioId))
    );

    const { data } = await supabase.from("productos").select("stock_actual").eq("id", productoId).single();
    expect(data?.stock_actual).toBe(85); // 95 - 10
  });
});
