import type { SupabaseClient } from "@supabase/supabase-js";

export interface ChequeoReciente {
  id: string;
  placa: string;
  tipoServicio: string;
  fechaHora: string;
  tieneProductos: boolean;
}

interface FilaChequeoConVehiculo {
  id: string;
  tipo_servicio: string;
  fecha_hora: string;
  vehiculos: { placa: string } | null;
}

export async function listarChequeosRecientes(
  supabase: SupabaseClient,
  horasAtras: number = 12
): Promise<ChequeoReciente[]> {
  const desde = new Date(Date.now() - horasAtras * 60 * 60 * 1000).toISOString();

  const { data: chequeos, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id, tipo_servicio, fecha_hora, vehiculos(placa)")
    .gte("fecha_hora", desde)
    .order("fecha_hora", { ascending: false });
  if (chequeosError) throw new Error(chequeosError.message);

  const filas = (chequeos ?? []) as unknown as FilaChequeoConVehiculo[];
  if (filas.length === 0) return [];

  const chequeoIds = filas.map((c) => c.id);
  const { data: usos, error: usosError } = await supabase
    .from("uso_productos")
    .select("chequeo_id")
    .in("chequeo_id", chequeoIds);
  if (usosError) throw new Error(usosError.message);

  const chequeoIdsConProductos = new Set((usos ?? []).map((u) => u.chequeo_id as string));

  return filas.map((c) => ({
    id: c.id,
    placa: c.vehiculos?.placa ?? "—",
    tipoServicio: c.tipo_servicio,
    fechaHora: c.fecha_hora,
    tieneProductos: chequeoIdsConProductos.has(c.id),
  }));
}
