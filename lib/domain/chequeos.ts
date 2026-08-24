import type { SupabaseClient } from "@supabase/supabase-js";
import { iniciarChequeoSchema, completarChecklistSchema } from "@/lib/domain/validation";
import type { ChequeoItemInput, IniciarChequeoInput } from "@/lib/domain/types";

export async function iniciarChequeo(
  supabase: SupabaseClient,
  input: IniciarChequeoInput
): Promise<string> {
  const parsed = iniciarChequeoSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de chequeo inválidos");
  }

  const { data, error } = await supabase.rpc("iniciar_chequeo", {
    p_vehiculo_id: input.vehiculoId,
    p_tipo_servicio: input.tipoServicio,
    p_registrado_por: input.registradoPor,
    p_lavadores: input.lavadores,
    p_encargado_id: input.encargadoId,
    p_notas_pertenencias: input.notasPertenencias ?? null,
  });

  if (error) throw new Error(error.message);
  return data as string;
}

export async function completarChecklistChequeo(
  supabase: SupabaseClient,
  chequeoId: string,
  registradoPor: string,
  items: ChequeoItemInput[]
): Promise<void> {
  const parsed = completarChecklistSchema.safeParse({ items });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Checklist inválido");
  }

  const { error } = await supabase.rpc("completar_checklist_chequeo", {
    p_chequeo_id: chequeoId,
    p_registrado_por: registradoPor,
    p_items: items.map((item) => ({
      punto_checklist_id: item.puntoChecklistId,
      resultado: item.resultado,
      descripcion_falla: item.descripcionFalla ?? null,
    })),
  });

  if (error) throw new Error(error.message);
}
