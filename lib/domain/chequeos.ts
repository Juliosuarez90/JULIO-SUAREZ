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

export interface ChequeoDetalle {
  id: string;
  fechaHora: string;
  tipoServicio: string;
  vehiculoId: string;
  placa: string;
  marcaModelo: string;
  encargadoNombre: string;
  lavadoresNombres: string[];
  notasPertenencias: string | null;
  checklistCompletado: boolean;
}

interface FilaChequeoDetalle {
  id: string;
  fecha_hora: string;
  tipo_servicio: string;
  notas_pertenencias: string | null;
  vehiculo_id: string;
  vehiculos: { placa: string; marca_modelo: string } | null;
  encargados: { nombre: string } | null;
  chequeo_lavadores: { lavadores: { nombre: string } | null }[];
  chequeo_items: { id: string }[];
}

export async function obtenerChequeo(
  supabase: SupabaseClient,
  chequeoId: string
): Promise<ChequeoDetalle> {
  const { data, error } = await supabase
    .from("chequeos")
    .select(
      `id, fecha_hora, tipo_servicio, notas_pertenencias, vehiculo_id,
       vehiculos(placa, marca_modelo),
       encargados(nombre),
       chequeo_lavadores(lavadores(nombre)),
       chequeo_items(id)`
    )
    .eq("id", chequeoId)
    .single();
  if (error) throw new Error(error.message);

  const fila = data as unknown as FilaChequeoDetalle;
  return {
    id: fila.id,
    fechaHora: fila.fecha_hora,
    tipoServicio: fila.tipo_servicio,
    vehiculoId: fila.vehiculo_id,
    placa: fila.vehiculos?.placa ?? "—",
    marcaModelo: fila.vehiculos?.marca_modelo ?? "—",
    encargadoNombre: fila.encargados?.nombre ?? "—",
    lavadoresNombres: fila.chequeo_lavadores
      .map((cl) => cl.lavadores?.nombre)
      .filter((n): n is string => Boolean(n)),
    notasPertenencias: fila.notas_pertenencias,
    checklistCompletado: fila.chequeo_items.length > 0,
  };
}
