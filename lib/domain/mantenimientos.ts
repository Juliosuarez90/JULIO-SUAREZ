import type { SupabaseClient } from "@supabase/supabase-js";
import { marcarFallaResuelta } from "@/lib/domain/fallas";

export interface RegistrarMantenimientoInput {
  equipoId: string;
  descripcion: string;
  realizadoPor: string;
  fallaId: string | null;
}

export async function registrarMantenimiento(
  supabase: SupabaseClient,
  input: RegistrarMantenimientoInput
): Promise<string> {
  if (!input.descripcion.trim()) {
    throw new Error("La descripción del mantenimiento es obligatoria");
  }

  const { data, error } = await supabase
    .from("mantenimientos_equipo")
    .insert({
      equipo_id: input.equipoId,
      descripcion: input.descripcion,
      realizado_por: input.realizadoPor,
      falla_id: input.fallaId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  if (input.fallaId) {
    await marcarFallaResuelta(supabase, input.fallaId);
  }

  return data.id as string;
}
