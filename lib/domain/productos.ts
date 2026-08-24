import type { SupabaseClient } from "@supabase/supabase-js";

export async function registrarUsoProducto(
  supabase: SupabaseClient,
  chequeoId: string,
  productoId: string,
  cantidad: number
): Promise<void> {
  if (cantidad <= 0) {
    throw new Error("La cantidad debe ser mayor a cero");
  }
  const { error } = await supabase.rpc("registrar_uso_producto", {
    p_chequeo_id: chequeoId,
    p_producto_id: productoId,
    p_cantidad: cantidad,
  });
  if (error) throw new Error(error.message);
}
