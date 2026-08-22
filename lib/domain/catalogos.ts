import type { SupabaseClient } from "@supabase/supabase-js";

export async function listarActivos<T>(
  supabaseFrom: SupabaseClient["from"],
  tabla: string,
  ordenarPor: string = "created_at"
): Promise<T[]> {
  const { data, error } = await supabaseFrom(tabla)
    .select("*")
    .eq("activo", true)
    .order(ordenarPor, { ascending: true });
  if (error) throw new Error(error.message);
  return data as T[];
}

export async function crearItem<T extends Record<string, unknown>>(
  supabaseFrom: SupabaseClient["from"],
  tabla: string,
  valores: T
): Promise<T> {
  const { data, error } = await supabaseFrom(tabla)
    .insert(valores)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as T;
}

export async function desactivarItem(
  supabaseFrom: SupabaseClient["from"],
  tabla: string,
  id: string
): Promise<void> {
  const { error } = await supabaseFrom(tabla)
    .update({ activo: false })
    .eq("id", id);
  if (error) throw new Error(error.message);
}
