import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarEntradaProducto } from "@/lib/domain/productos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import { movimientosProducto } from "@/lib/domain/reportes";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let productoId: string;
let vehiculoId: string;
let usuarioId: string;
let encargadoId: string;
let chequeoId: string;

beforeAll(async () => {
  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto MP ${Date.now()}`, unidad_medida: "ml", stock_actual: 100, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa: `MP${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `movimientos-producto-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado MP ${Date.now()}` })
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
  await supabase.from("entradas_productos").delete().eq("producto_id", productoId);
  await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoId);
  await supabase.from("chequeos").delete().eq("id", chequeoId);
  await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  await supabase.from("encargados").delete().eq("id", encargadoId);
  await supabase.from("productos").delete().eq("id", productoId);
  await supabase.auth.admin.deleteUser(usuarioId);
});

describe("movimientosProducto", () => {
  it("returns both an entrada and a salida for the product inside the window, and excludes rows outside it", async () => {
    await registrarEntradaProducto(supabase, productoId, 20, undefined, usuarioId);
    await registrarUsoProducto(supabase, chequeoId, productoId, 5, usuarioId);

    const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const movimientos = await movimientosProducto(supabase, desde, hasta);
    const propios = movimientos.filter((m) => m.productoNombre.startsWith("Producto MP"));

    expect(propios).toHaveLength(2);
    expect(propios.some((m) => m.tipo === "entrada" && m.cantidad === 20)).toBe(true);
    expect(propios.some((m) => m.tipo === "salida" && m.cantidad === 5)).toBe(true);

    const fueraDesde = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const fueraHasta = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const fuera = await movimientosProducto(supabase, fueraDesde, fueraHasta);
    expect(fuera.some((m) => m.productoNombre.startsWith("Producto MP"))).toBe(false);
  });
});
