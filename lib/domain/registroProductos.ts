import type { SupabaseClient } from "@supabase/supabase-js";
import { nombreVisibleDeCorreo } from "@/lib/domain/usuarios";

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

export interface ChequeoPendiente {
  id: string;
  placa: string;
  marcaModelo: string;
  tipoServicio: string;
  encargadoNombre: string;
  fechaHora: string;
}

interface FilaChequeoPendiente {
  id: string;
  tipo_servicio: string;
  fecha_hora: string;
  vehiculos: { placa: string; marca_modelo: string } | null;
  encargados: { nombre: string } | null;
}

export async function listarChequeosPendientes(supabase: SupabaseClient): Promise<ChequeoPendiente[]> {
  const { data: chequeos, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id, tipo_servicio, fecha_hora, vehiculos(placa, marca_modelo), encargados(nombre)")
    .order("fecha_hora", { ascending: false });
  if (chequeosError) throw new Error(chequeosError.message);

  const filas = (chequeos ?? []) as unknown as FilaChequeoPendiente[];
  if (filas.length === 0) return [];

  const chequeoIds = filas.map((c) => c.id);
  const { data: items, error: itemsError } = await supabase
    .from("chequeo_items")
    .select("chequeo_id")
    .in("chequeo_id", chequeoIds);
  if (itemsError) throw new Error(itemsError.message);

  const chequeoIdsConItems = new Set((items ?? []).map((i) => i.chequeo_id as string));

  return filas
    .filter((c) => !chequeoIdsConItems.has(c.id))
    .slice(0, 100)
    .map((c) => ({
      id: c.id,
      placa: c.vehiculos?.placa ?? "—",
      marcaModelo: c.vehiculos?.marca_modelo ?? "—",
      tipoServicio: c.tipo_servicio,
      encargadoNombre: c.encargados?.nombre ?? "—",
      fechaHora: c.fecha_hora,
    }));
}

export interface UsoProductoRegistrado {
  productoNombre: string;
  unidadMedida: string;
  cantidad: number;
  registradoPorNombre: string;
}

interface FilaUsoProducto {
  cantidad: number;
  productos: { nombre: string; unidad_medida: string } | null;
  perfiles: { email: string | null } | null;
}

export async function listarUsosProductoDeChequeo(
  supabase: SupabaseClient,
  chequeoId: string
): Promise<UsoProductoRegistrado[]> {
  const { data, error } = await supabase
    .from("uso_productos")
    .select("cantidad, productos(nombre, unidad_medida), perfiles(email)")
    .eq("chequeo_id", chequeoId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const filas = (data ?? []) as unknown as FilaUsoProducto[];
  return filas.map((f) => ({
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    cantidad: f.cantidad,
    registradoPorNombre: nombreVisibleDeCorreo(f.perfiles?.email),
  }));
}
