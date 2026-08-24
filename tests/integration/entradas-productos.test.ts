import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { registrarEntradaProducto } from "@/lib/domain/productos";

const url = process.env.SUPABASE_TEST_URL!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;

const supabase = createClient(url, process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!);

let productoId: string;
let usuarioId: string;
const createdEntradaProductoIds: string[] = [];

beforeAll(async () => {
  const { data: producto } = await supabase
    .from("productos")
    .insert({ nombre: `Producto EP ${Date.now()}`, unidad_medida: "ml", stock_actual: 10, stock_minimo: 0 })
    .select()
    .single();
  productoId = producto!.id;

  const { data: usuario } = await supabase.auth.admin.createUser({
    email: `entrada-producto-${Date.now()}@lavado.test`,
    password: "clave-segura-123",
    email_confirm: true,
  });
  usuarioId = usuario!.user!.id;
});

afterAll(async () => {
  for (const id of createdEntradaProductoIds) {
    await supabase.from("entradas_productos").delete().eq("id", id);
  }
  if (productoId) await supabase.from("productos").delete().eq("id", productoId);
  if (usuarioId) await supabase.auth.admin.deleteUser(usuarioId);
});

describe("registrarEntradaProducto", () => {
  it("increments stock_actual and leaves an entradas_productos row", async () => {
    await registrarEntradaProducto(supabase, productoId, 15, "Entrega de proveedor", usuarioId);

    const { data: producto } = await supabase
      .from("productos")
      .select("stock_actual")
      .eq("id", productoId)
      .single();
    expect(producto?.stock_actual).toBe(25);

    const { data: entradas } = await supabase
      .from("entradas_productos")
      .select("id, producto_id, cantidad, notas")
      .eq("producto_id", productoId);
    expect(entradas).toHaveLength(1);
    expect(entradas![0].cantidad).toBe(15);
    expect(entradas![0].notas).toBe("Entrega de proveedor");
    createdEntradaProductoIds.push(entradas![0].id);
  });

  it("rejects a cantidad of zero or less before calling the database", async () => {
    await expect(
      registrarEntradaProducto(supabase, productoId, 0, undefined, usuarioId)
    ).rejects.toThrow(/mayor a cero/i);
  });
});

describe("registrar_entrada_producto RPC rejects anonymous callers", () => {
  it("rejects registrar_entrada_producto called with only the anon key (no session)", async () => {
    const plainAnonClient = createClient(url, anonKey, {
      auth: { persistSession: false },
    });

    const { data, error } = await plainAnonClient.rpc("registrar_entrada_producto", {
      p_producto_id: productoId,
      p_cantidad: 5,
      p_notas: null,
      p_registrado_por: usuarioId,
    });

    expect(data).toBeNull();
    expect(error).not.toBeNull();
    expect(error!.message).toMatch(/permission denied/i);
  });
});
