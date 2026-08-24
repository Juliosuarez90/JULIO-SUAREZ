import type { SupabaseClient } from "@supabase/supabase-js";
import { crearChequeoSchema } from "@/lib/domain/validation";
import type { CrearChequeoInput } from "@/lib/domain/types";

export async function crearChequeo(
  supabase: SupabaseClient,
  input: CrearChequeoInput
): Promise<string> {
  const parsed = crearChequeoSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de chequeo inválidos");
  }

  const { data, error } = await supabase.rpc("crear_chequeo", {
    p_vehiculo_id: input.vehiculoId,
    p_tipo_servicio: input.tipoServicio,
    p_registrado_por: input.registradoPor,
    p_lavadores: input.lavadores,
    p_encargado_id: input.encargadoId,
    p_items: input.items.map((item) => ({
      punto_checklist_id: item.puntoChecklistId,
      resultado: item.resultado,
      descripcion_falla: item.descripcionFalla ?? null,
    })),
    p_notas_pertenencias: input.notasPertenencias ?? null,
  });

  if (error) throw new Error(error.message);
  return data as string;
}
