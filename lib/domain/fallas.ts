import type { SupabaseClient } from "@supabase/supabase-js";
import { fallaSchema } from "@/lib/domain/validation";
import type { FallaInput } from "@/lib/domain/types";

export async function crearFalla(
  supabase: SupabaseClient,
  input: FallaInput,
  reportadoPor: string
): Promise<string> {
  const parsed = fallaSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de falla inválidos");
  }

  // Insert the *parsed* values, not the raw input: fallaSchema trims
  // `descripcion`, and any future schema transform must reach the database too.
  const { data, error } = await supabase
    .from("fallas")
    .insert({
      chequeo_item_id: parsed.data.chequeoItemId,
      vehiculo_id: parsed.data.vehiculoId,
      equipo_id: parsed.data.equipoId,
      producto_id: parsed.data.productoId,
      descripcion: parsed.data.descripcion,
      reportado_por: reportadoPor,
      estado: "abierta",
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function marcarFallaResuelta(
  supabase: SupabaseClient,
  fallaId: string
): Promise<void> {
  const { error } = await supabase.from("fallas").update({ estado: "resuelta" }).eq("id", fallaId);
  if (error) throw new Error(error.message);
}
