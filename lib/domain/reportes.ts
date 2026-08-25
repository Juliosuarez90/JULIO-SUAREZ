import type { SupabaseClient } from "@supabase/supabase-js";
import type { Producto } from "@/lib/domain/types";
import { mapRowToCamelCase } from "@/lib/domain/casing";
import { nombreVisibleDeCorreo } from "@/lib/domain/usuarios";

export interface FiltrosHistorialFallas {
  vehiculoId?: string;
  equipoId?: string;
  desde?: string;
  hasta?: string;
}

export interface FallaReporte {
  id: string;
  descripcion: string;
  fecha: string;
  estado: "abierta" | "resuelta";
  vehiculoId: string | null;
  equipoId: string | null;
}

export async function historialFallas(
  supabase: SupabaseClient,
  filtros: FiltrosHistorialFallas
): Promise<FallaReporte[]> {
  let query = supabase
    .from("fallas")
    .select("id, descripcion, fecha, estado, vehiculo_id, equipo_id")
    .order("fecha", { ascending: false });

  if (filtros.vehiculoId) query = query.eq("vehiculo_id", filtros.vehiculoId);
  if (filtros.equipoId) query = query.eq("equipo_id", filtros.equipoId);
  if (filtros.desde) query = query.gte("fecha", filtros.desde);
  if (filtros.hasta) query = query.lte("fecha", filtros.hasta);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((f) => ({
    id: f.id,
    descripcion: f.descripcion,
    fecha: f.fecha,
    estado: f.estado,
    vehiculoId: f.vehiculo_id,
    equipoId: f.equipo_id,
  }));
}

export interface RankingLavador {
  lavadorId: string;
  total: number;
}

// Counts every falla attached to a chequeo, whether it was born in the
// checklist or added afterwards (see 0021_fallas_chequeo_id.sql). Reading
// `chequeo_id` straight off the falla replaced the old fallas →
// chequeo_items → chequeo_lavadores fan-out: one `.in()` fewer, and the
// remaining one is over deduplicated chequeo ids instead of one id per
// falla, which is what used to push the request against PostgREST's
// URL-length ceiling.
export async function rankingFallasPorLavador(
  supabase: SupabaseClient,
  desde: string | null,
  hasta: string | null
): Promise<RankingLavador[]> {
  let fallasQuery = supabase
    .from("fallas")
    .select("chequeo_id, fecha")
    .not("chequeo_id", "is", null);
  if (desde) fallasQuery = fallasQuery.gte("fecha", desde);
  if (hasta) fallasQuery = fallasQuery.lte("fecha", hasta);

  const { data: fallas, error: fallasError } = await fallasQuery;
  if (fallasError) throw new Error(fallasError.message);
  if (!fallas || fallas.length === 0) return [];

  const chequeoIds = [...new Set(fallas.map((f) => f.chequeo_id as string))];
  const { data: lavadores, error: lavadoresError } = await supabase
    .from("chequeo_lavadores")
    .select("chequeo_id, lavador_id")
    .in("chequeo_id", chequeoIds);
  if (lavadoresError) throw new Error(lavadoresError.message);

  const lavadoresPorChequeo = new Map<string, string[]>();
  for (const l of lavadores ?? []) {
    const lista = lavadoresPorChequeo.get(l.chequeo_id) ?? [];
    lista.push(l.lavador_id);
    lavadoresPorChequeo.set(l.chequeo_id, lista);
  }

  const conteo = new Map<string, number>();
  for (const falla of fallas) {
    for (const lavadorId of lavadoresPorChequeo.get(falla.chequeo_id as string) ?? []) {
      conteo.set(lavadorId, (conteo.get(lavadorId) ?? 0) + 1);
    }
  }

  return Array.from(conteo.entries())
    .map(([lavadorId, total]) => ({ lavadorId, total }))
    .sort((a, b) => b.total - a.total);
}

export async function rankingExcelenciaPorLavador(
  supabase: SupabaseClient,
  desde: string | null,
  hasta: string | null
): Promise<RankingLavador[]> {
  let chequeosQuery = supabase.from("chequeos").select("id");
  if (desde) chequeosQuery = chequeosQuery.gte("fecha_hora", desde);
  if (hasta) chequeosQuery = chequeosQuery.lte("fecha_hora", hasta);

  const { data: chequeos, error: chequeosError } = await chequeosQuery;
  if (chequeosError) throw new Error(chequeosError.message);
  if (!chequeos || chequeos.length === 0) return [];

  const chequeoIds = chequeos.map((c) => c.id as string);
  const { data: items, error: itemsError } = await supabase
    .from("chequeo_items")
    .select("chequeo_id")
    .eq("resultado", "excelente")
    .in("chequeo_id", chequeoIds);
  if (itemsError) throw new Error(itemsError.message);
  if (!items || items.length === 0) return [];

  const { data: lavadores, error: lavadoresError } = await supabase
    .from("chequeo_lavadores")
    .select("chequeo_id, lavador_id")
    .in("chequeo_id", chequeoIds);
  if (lavadoresError) throw new Error(lavadoresError.message);

  const lavadoresPorChequeo = new Map<string, string[]>();
  for (const l of lavadores ?? []) {
    const lista = lavadoresPorChequeo.get(l.chequeo_id) ?? [];
    lista.push(l.lavador_id);
    lavadoresPorChequeo.set(l.chequeo_id, lista);
  }

  const conteo = new Map<string, number>();
  for (const item of items) {
    for (const lavadorId of lavadoresPorChequeo.get(item.chequeo_id as string) ?? []) {
      conteo.set(lavadorId, (conteo.get(lavadorId) ?? 0) + 1);
    }
  }

  return Array.from(conteo.entries())
    .map(([lavadorId, total]) => ({ lavadorId, total }))
    .sort((a, b) => b.total - a.total);
}

interface FilaFallaConPunto {
  chequeo_items: {
    punto_checklist_id: string;
    puntos_checklist: { nombre: string } | null;
  } | null;
}

export async function fallasPorPuntoChecklist(
  supabase: SupabaseClient
): Promise<{ punto: string; total: number }[]> {
  const { data, error } = await supabase
    .from("fallas")
    .select("chequeo_items(punto_checklist_id, puntos_checklist(nombre))")
    .not("chequeo_item_id", "is", null);
  if (error) throw new Error(error.message);

  const conteo = new Map<string, number>();
  for (const fila of (data ?? []) as unknown as FilaFallaConPunto[]) {
    const nombre = fila.chequeo_items?.puntos_checklist?.nombre;
    if (!nombre) continue;
    conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1);
  }
  return Array.from(conteo.entries())
    .map(([punto, total]) => ({ punto, total }))
    .sort((a, b) => b.total - a.total);
}

export interface TotalProducto {
  productoId: string;
  nombre: string;
  unidadMedida: string;
  total: number;
}

export async function totalesProductosUsados(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<TotalProducto[]> {
  const { data: chequeosEnVentana, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id")
    .gte("fecha_hora", desde)
    .lte("fecha_hora", hasta);
  if (chequeosError) throw new Error(chequeosError.message);
  if (!chequeosEnVentana || chequeosEnVentana.length === 0) return [];

  const chequeoIds = chequeosEnVentana.map((c) => c.id as string);
  const { data: usos, error: usosError } = await supabase
    .from("uso_productos")
    .select("producto_id, cantidad")
    .in("chequeo_id", chequeoIds);
  if (usosError) throw new Error(usosError.message);
  if (!usos || usos.length === 0) return [];

  const cantidadPorProducto = new Map<string, number>();
  for (const uso of usos) {
    const actual = cantidadPorProducto.get(uso.producto_id as string) ?? 0;
    cantidadPorProducto.set(uso.producto_id as string, actual + (uso.cantidad as number));
  }

  const productoIds = [...cantidadPorProducto.keys()];
  const { data: productos, error: productosError } = await supabase
    .from("productos")
    .select("id, nombre, unidad_medida")
    .in("id", productoIds);
  if (productosError) throw new Error(productosError.message);

  return (productos ?? [])
    .map((p) => ({
      productoId: p.id as string,
      nombre: p.nombre as string,
      unidadMedida: p.unidad_medida as string,
      total: cantidadPorProducto.get(p.id as string) ?? 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export interface HistorialChequeo {
  id: string;
  fecha: string;
  vehiculo: { placa: string; marcaModelo: string };
  tipoServicio: string;
  encargadoNombre: string;
  lavadoresNombres: string[];
  productos: { nombre: string; cantidad: number; unidadMedida: string; registradoPorNombre: string }[];
}

interface FilaHistorialChequeo {
  id: string;
  fecha_hora: string;
  tipo_servicio: string;
  vehiculos: { placa: string; marca_modelo: string } | null;
  encargados: { nombre: string } | null;
  chequeo_lavadores: { lavadores: { nombre: string } | null }[];
  uso_productos: {
    cantidad: number;
    productos: { nombre: string; unidad_medida: string } | null;
    perfiles: { email: string | null } | null;
  }[];
}

export async function historialChequeos(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<HistorialChequeo[]> {
  const { data, error } = await supabase
    .from("chequeos")
    .select(
      `id, fecha_hora, tipo_servicio,
       vehiculos(placa, marca_modelo),
       encargados(nombre),
       chequeo_lavadores(lavadores(nombre)),
       uso_productos(cantidad, productos(nombre, unidad_medida), perfiles(email))`
    )
    .gte("fecha_hora", desde)
    .lte("fecha_hora", hasta)
    .order("fecha_hora", { ascending: false });
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as FilaHistorialChequeo[]).map((fila) => ({
    id: fila.id,
    fecha: fila.fecha_hora,
    vehiculo: {
      placa: fila.vehiculos?.placa ?? "",
      marcaModelo: fila.vehiculos?.marca_modelo ?? "",
    },
    tipoServicio: fila.tipo_servicio,
    encargadoNombre: fila.encargados?.nombre ?? "",
    lavadoresNombres: fila.chequeo_lavadores
      .map((cl) => cl.lavadores?.nombre)
      .filter((n): n is string => Boolean(n)),
    productos: fila.uso_productos
      .filter((up) => up.productos)
      .map((up) => ({
        nombre: up.productos!.nombre,
        cantidad: up.cantidad,
        unidadMedida: up.productos!.unidad_medida,
        registradoPorNombre: nombreVisibleDeCorreo(up.perfiles?.email),
      })),
  }));
}

export async function productosBajoStockMinimo(supabase: SupabaseClient): Promise<Producto[]> {
  // PostgREST's .filter()/.lte() compare a column against a scalar literal,
  // not another column, so a column-vs-column comparison (stock_actual <=
  // stock_minimo) cannot be expressed as a query-string filter here. Fetch
  // active products and compare the two mapped fields in JS instead.
  const { data, error } = await supabase.from("productos").select("*").eq("activo", true);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((row) => mapRowToCamelCase<Producto>(row))
    .filter((p) => p.stockActual <= p.stockMinimo);
}

export interface MovimientoProducto {
  fecha: string;
  productoNombre: string;
  unidadMedida: string;
  tipo: "entrada" | "salida";
  cantidad: number;
}

interface FilaMovimiento {
  fecha: string;
  cantidad: number;
  productos: { nombre: string; unidad_medida: string } | null;
}

// PostgREST caps every response at max_rows (1000, see supabase/config.toml,
// also the Supabase Cloud default). Each query below orders by the most
// recent rows first and caps at that same limit explicitly, so that IF a
// period ever has more than 1000 entradas or usos, the truncation is at
// least deterministic (most recent rows kept) instead of an arbitrary
// unordered subset. This is a known limitation for very high-volume periods,
// not a bug to silently work around further — this app's scale is a single
// car wash business.
export async function movimientosProducto(
  supabase: SupabaseClient,
  desde: string,
  hasta: string
): Promise<MovimientoProducto[]> {
  const { data: entradas, error: entradasError } = await supabase
    .from("entradas_productos")
    .select("fecha, cantidad, productos(nombre, unidad_medida)")
    .gte("fecha", desde)
    .lte("fecha", hasta)
    .order("fecha", { ascending: false })
    .limit(1000);
  if (entradasError) throw new Error(entradasError.message);

  // Filtered by the parent chequeo's fecha_hora (not uso_productos.created_at)
  // for consistency with totalesProductosUsados above, which uses the same
  // join. A chequeo can now start well before its products are registered
  // (two-phase chequeo flow), so these two columns can disagree near a
  // period boundary — keeping both reports on fecha_hora keeps their totals
  // for the same period in agreement.
  const { data: usos, error: usosError } = await supabase
    .from("uso_productos")
    .select("cantidad, chequeos!inner(fecha_hora), productos(nombre, unidad_medida)")
    .gte("chequeos.fecha_hora", desde)
    .lte("chequeos.fecha_hora", hasta)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (usosError) throw new Error(usosError.message);

  const filasEntrada = ((entradas ?? []) as unknown as FilaMovimiento[]).map((f) => ({
    fecha: f.fecha,
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    tipo: "entrada" as const,
    cantidad: f.cantidad,
  }));

  const filasUso = (
    (usos ?? []) as unknown as {
      cantidad: number;
      chequeos: { fecha_hora: string } | null;
      productos: { nombre: string; unidad_medida: string } | null;
    }[]
  ).map((f) => ({
    fecha: f.chequeos?.fecha_hora ?? "",
    productoNombre: f.productos?.nombre ?? "—",
    unidadMedida: f.productos?.unidad_medida ?? "",
    tipo: "salida" as const,
    cantidad: f.cantidad,
  }));

  return [...filasEntrada, ...filasUso].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );
}

export interface HistorialLavadorChequeo {
  id: string;
  fecha: string;
  vehiculoPlaca: string;
  tipoServicio: string;
}

export interface HistorialLavadorFalla {
  id: string;
  descripcion: string;
  fecha: string;
  estado: "abierta" | "resuelta";
}

export interface HistorialLavador {
  totalChequeos: number;
  chequeos: HistorialLavadorChequeo[];
  fallas: HistorialLavadorFalla[];
}

interface FilaChequeoLavador {
  id: string;
  fecha_hora: string;
  tipo_servicio: string;
  vehiculos: { placa: string } | null;
}

/**
 * One lavador's own work in a period: which vehicles they washed, under
 * which service, and every falla charged to those chequeos.
 *
 * Fallas are read off `fallas.chequeo_id`, not through `chequeo_items` —
 * that way a falla added to the chequeo after the checklist was closed
 * (client sends photos two days later) shows up here too, exactly as it
 * already does in `rankingFallasPorLavador`.
 */
export async function historialLavador(
  supabase: SupabaseClient,
  lavadorId: string,
  desde: string,
  hasta: string
): Promise<HistorialLavador> {
  const { data: vinculos, error: vinculosError } = await supabase
    .from("chequeo_lavadores")
    .select("chequeo_id")
    .eq("lavador_id", lavadorId);
  if (vinculosError) throw new Error(vinculosError.message);

  const chequeoIdsDelLavador = (vinculos ?? []).map((v) => v.chequeo_id as string);
  if (chequeoIdsDelLavador.length === 0) {
    return { totalChequeos: 0, chequeos: [], fallas: [] };
  }

  const { data: chequeosData, error: chequeosError } = await supabase
    .from("chequeos")
    .select("id, fecha_hora, tipo_servicio, vehiculos(placa)")
    .in("id", chequeoIdsDelLavador)
    .gte("fecha_hora", desde)
    .lte("fecha_hora", hasta)
    .order("fecha_hora", { ascending: false });
  if (chequeosError) throw new Error(chequeosError.message);

  const filas = (chequeosData ?? []) as unknown as FilaChequeoLavador[];
  const chequeoIdsEnRango = filas.map((f) => f.id);

  let fallas: HistorialLavadorFalla[] = [];
  if (chequeoIdsEnRango.length > 0) {
    const { data: fallasData, error: fallasError } = await supabase
      .from("fallas")
      .select("id, descripcion, fecha, estado")
      .in("chequeo_id", chequeoIdsEnRango)
      .order("fecha", { ascending: false });
    if (fallasError) throw new Error(fallasError.message);
    fallas = (fallasData ?? []) as HistorialLavadorFalla[];
  }

  return {
    totalChequeos: filas.length,
    chequeos: filas.map((f) => ({
      id: f.id,
      fecha: f.fecha_hora,
      vehiculoPlaca: f.vehiculos?.placa ?? "—",
      tipoServicio: f.tipo_servicio,
    })),
    fallas,
  };
}
