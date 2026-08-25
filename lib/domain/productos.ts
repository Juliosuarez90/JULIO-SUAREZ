import type { SupabaseClient } from "@supabase/supabase-js";

export async function registrarUsoProducto(
  supabase: SupabaseClient,
  chequeoId: string,
  productoId: string,
  cantidad: number,
  registradoPor: string
): Promise<void> {
  if (cantidad <= 0) {
    throw new Error("La cantidad debe ser mayor a cero");
  }
  const { error } = await supabase.rpc("registrar_uso_producto", {
    p_chequeo_id: chequeoId,
    p_producto_id: productoId,
    p_cantidad: cantidad,
    p_registrado_por: registradoPor,
  });
  if (error) throw new Error(error.message);
}

export async function registrarEntradaProducto(
  supabase: SupabaseClient,
  productoId: string,
  cantidad: number,
  notas: string | undefined,
  registradoPor: string
): Promise<void> {
  if (cantidad <= 0) {
    throw new Error("La cantidad debe ser mayor a cero");
  }

  const { error } = await supabase.rpc("registrar_entrada_producto", {
    p_producto_id: productoId,
    p_cantidad: cantidad,
    p_registrado_por: registradoPor,
    p_notas: notas ?? null,
  });

  if (error) throw new Error(error.message);
}
