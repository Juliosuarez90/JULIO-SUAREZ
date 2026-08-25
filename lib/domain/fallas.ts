import type { SupabaseClient } from "@supabase/supabase-js";
import { fallaSchema, editarFallaSchema } from "@/lib/domain/validation";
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
      chequeo_id: parsed.data.chequeoId,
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

/**
 * Corrects the wording of an already-registered falla. Only the description
 * is editable: what the falla is attached to (chequeo, vehículo, equipo,
 * producto) is how it is counted in the reports, so re-pointing it after
 * the fact would silently rewrite a past ranking.
 */
export async function actualizarFalla(
  supabase: SupabaseClient,
  fallaId: string,
  descripcion: string
): Promise<void> {
  const parsed = editarFallaSchema.safeParse({ descripcion });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Datos de falla inválidos");
  }

  const { error } = await supabase
    .from("fallas")
    .update({ descripcion: parsed.data.descripcion })
    .eq("id", fallaId);
  if (error) throw new Error(error.message);
}

export interface FallaDeChequeo {
  id: string;
  descripcion: string;
  fecha: string;
  estado: "abierta" | "resuelta";
  /** null for a falla added after the fact, set for one born in the checklist. */
  puntoChecklist: string | null;
}

interface FilaFallaDeChequeo {
  id: string;
  descripcion: string;
  fecha: string;
  estado: "abierta" | "resuelta";
  chequeo_items: { puntos_checklist: { nombre: string } | null } | null;
}

export async function listarFallasDeChequeo(
  supabase: SupabaseClient,
  chequeoId: string
): Promise<FallaDeChequeo[]> {
  const { data, error } = await supabase
    .from("fallas")
    .select("id, descripcion, fecha, estado, chequeo_items(puntos_checklist(nombre))")
    .eq("chequeo_id", chequeoId)
    .order("fecha", { ascending: true });
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as FilaFallaDeChequeo[]).map((f) => ({
    id: f.id,
    descripcion: f.descripcion,
    fecha: f.fecha,
    estado: f.estado,
    puntoChecklist: f.chequeo_items?.puntos_checklist?.nombre ?? null,
  }));
}
