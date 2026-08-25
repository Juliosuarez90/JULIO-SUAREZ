import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { listarChequeosRecientes } from "@/lib/domain/registroProductos";
import { registrarUsoProducto } from "@/lib/domain/productos";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let usuarioId: string;
let vehiculoId: string;
let productoId: string;
let encargadoId: string;
let chequeoReciente: string;
let chequeoConProducto: string;
let chequeoViejo: string;
const placa = `RP${Date.now()}`;

beforeAll(async () => {
  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `registro-productos-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;

  const { data: vehiculo } = await supabase
    .from("vehiculos")
    .insert({ placa, marca_modelo: "Test Motors", tipo: "sedan" })
    .select()
    .single();
  vehiculoId = vehiculo!.id;

  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto RP ${Date.now()}`, unidad_medida: "ml", stock_actual: 100, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: encargado } = await supabase
    .from("encargados")
    .insert({ nombre: `Encargado Prod ${Date.now()}` })
    .select()
    .single();
  encargadoId = encargado!.id;

  const ahora = new Date();
  const hace1h = new Date(ahora.getTime() - 1 * 60 * 60 * 1000);
  const hace2h = new Date(ahora.getTime() - 2 * 60 * 60 * 1000);
  const hace20h = new Date(ahora.getTime() - 20 * 60 * 60 * 1000);

  const { data: c1 } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, encargado_id: encargadoId, fecha_hora: hace1h.toISOString() })
    .select()
    .single();
  chequeoReciente = c1!.id;

  const { data: c2 } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado básico", registrado_por: usuarioId, encargado_id: encargadoId, fecha_hora: hace2h.toISOString() })
    .select()
    .single();
  chequeoConProducto = c2!.id;

  const { data: c3 } = await supabase
    .from("chequeos")
    .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, encargado_id: encargadoId, fecha_hora: hace20h.toISOString() })
    .select()
    .single();
  chequeoViejo = c3!.id;

  await supabase
    .from("uso_productos")
    .insert({ chequeo_id: chequeoConProducto, producto_id: productoId, cantidad: 50 });
});

afterAll(async () => {
  await supabase.from("uso_productos").delete().eq("chequeo_id", chequeoConProducto);
  await supabase.from("chequeos").delete().in("id", [chequeoReciente, chequeoConProducto, chequeoViejo]);
  await supabase.from("productos").delete().eq("id", productoId);
  await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  await supabase.from("encargados").delete().eq("id", encargadoId);
  await supabase.auth.admin.deleteUser(usuarioId);
});

describe("listarChequeosRecientes", () => {
  it("incluye chequeos dentro de la ventana y excluye los más viejos", async () => {
    const resultado = await listarChequeosRecientes(supabase, 12);
    const ids = resultado.map((c) => c.id);

    expect(ids).toContain(chequeoReciente);
    expect(ids).toContain(chequeoConProducto);
    expect(ids).not.toContain(chequeoViejo);
  });

  it("marca correctamente cuáles chequeos ya tienen productos registrados", async () => {
    const resultado = await listarChequeosRecientes(supabase, 12);

    const sinProductos = resultado.find((c) => c.id === chequeoReciente);
    const conProductos = resultado.find((c) => c.id === chequeoConProducto);

    expect(sinProductos?.tieneProductos).toBe(false);
    expect(conProductos?.tieneProductos).toBe(true);
    expect(conProductos?.placa).toBe(placa);
    expect(conProductos?.tipoServicio).toBe("Lavado básico");
  });

  it("ordena del más reciente al más viejo", async () => {
    const resultado = await listarChequeosRecientes(supabase, 12);
    const fechas = resultado.map((c) => new Date(c.fechaHora).getTime());
    const ordenadas = [...fechas].sort((a, b) => b - a);
    expect(fechas).toEqual(ordenadas);
  });
});

describe("registrarUsoProducto refleja en listarChequeosRecientes", () => {
  let usuarioId: string;
  let vehiculoId: string;
  let productoId: string;
  let chequeoId: string;
  let encargadoIdLocal: string;

  beforeAll(async () => {
    const { data: usuario } = await supabase.auth.admin.createUser({
      email: `registro-productos-write-read-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    usuarioId = usuario!.user!.id;

    const { data: vehiculo } = await supabase
      .from("vehiculos")
      .insert({ placa: `WR${Date.now()}`, marca_modelo: "Test Motors", tipo: "sedan" })
      .select()
      .single();
    vehiculoId = vehiculo!.id;

    const { data: producto } = await supabase
      .from("productos")
      .insert({ nombre: `Producto WR ${Date.now()}`, unidad_medida: "ml", stock_actual: 100, stock_minimo: 0 })
      .select()
      .single();
    productoId = producto!.id;

    const { data: encargadoLocal } = await supabase
      .from("encargados")
      .insert({ nombre: `Encargado WR ${Date.now()}` })
      .select()
      .single();
    encargadoIdLocal = encargadoLocal!.id;

    const { data: chequeo } = await supabase
      .from("chequeos")
      .insert({ vehiculo_id: vehiculoId, tipo_servicio: "Lavado completo", registrado_por: usuarioId, encargado_id: encargadoIdLocal })
      .select()
      .single();
    chequeoId = chequeo!.id;
  });

  afterAll(async () => {
    // Deleting the chequeo cascades to uso_productos (on delete cascade on
    // chequeo_id), so it must run before the producto delete below —
    // uso_productos.producto_id has no cascade and would otherwise block it.
    if (chequeoId) {
      await supabase.from("chequeos").delete().eq("id", chequeoId);
    }
    if (vehiculoId) {
      await supabase.from("vehiculos").delete().eq("id", vehiculoId);
    }
    if (productoId) {
      await supabase.from("productos").delete().eq("id", productoId);
    }
    if (encargadoIdLocal) {
      await supabase.from("encargados").delete().eq("id", encargadoIdLocal);
    }
    if (usuarioId) {
      await supabase.auth.admin.deleteUser(usuarioId);
    }
  });

  it("marca tieneProductos=true tras registrar un uso real con registrarUsoProducto", async () => {
    const antes = await listarChequeosRecientes(supabase, 12);
    const filaAntes = antes.find((c) => c.id === chequeoId);
    expect(filaAntes?.tieneProductos).toBe(false);

    await registrarUsoProducto(supabase, chequeoId, productoId, 3, usuarioId);

    const despues = await listarChequeosRecientes(supabase, 12);
    const filaDespues = despues.find((c) => c.id === chequeoId);
    expect(filaDespues?.tieneProductos).toBe(true);
  });
});
