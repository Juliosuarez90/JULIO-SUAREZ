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

  const { data, error } = await supabase
    .from("fallas")
    .insert({
      chequeo_item_id: input.chequeoItemId,
      vehiculo_id: input.vehiculoId,
      equipo_id: input.equipoId,
      producto_id: input.productoId,
      descripcion: input.descripcion,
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
