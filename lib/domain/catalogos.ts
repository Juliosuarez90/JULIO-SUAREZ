import type { SupabaseClient } from "@supabase/supabase-js";
import { mapRowToCamelCase } from "@/lib/domain/casing";

/**
 * Lists the active rows of a catalog table, already mapped to the camelCase
 * shape of the domain types (`Vehiculo`, `Producto`, `Equipo`,
 * `PuntoChecklist`).
 *
 * The mapping lives here, at the Postgres→domain boundary, on purpose: this
 * used to return `data as T[]`, i.e. raw snake_case rows asserted to be
 * camelCase domain objects. That type-system lie produced the same
 * undefined-field bug at four separate call sites, each patched locally. Every
 * caller now gets correctly-cased data without having to remember to map.
 */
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
  return ((data ?? []) as Record<string, unknown>[]).map((row) => mapRowToCamelCase<T>(row));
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
