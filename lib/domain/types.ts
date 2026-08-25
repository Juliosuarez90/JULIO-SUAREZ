export interface Vehiculo {
  id: string;
  placa: string;
  marcaModelo: string;
  tipo: string;
  color: string;
  activo: boolean;
}

export interface TipoServicio {
  id: string;
  nombre: string;
  activo: boolean;
}

export interface PuntoChecklist {
  id: string;
  nombre: string;
  orden: number;
  activo: boolean;
}

export interface Producto {
  id: string;
  nombre: string;
  unidadMedida: string;
  stockActual: number;
  stockMinimo: number;
  activo: boolean;
}

export interface Lavador {
  id: string;
  nombre: string;
  activo: boolean;
}

export interface Encargado {
  id: string;
  nombre: string;
  activo: boolean;
}

export interface Equipo {
  id: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
}

export type ResultadoChecklist = "excelente" | "corregir";

export interface ChequeoItemInput {
  puntoChecklistId: string;
  resultado: ResultadoChecklist;
  descripcionFalla?: string;
}

export interface IniciarChequeoInput {
  vehiculoId: string;
  tipoServicio: string;
  registradoPor: string;
  lavadores: string[];
  encargadoId: string;
  notasPertenencias?: string;
}

export interface FallaInput {
  descripcion: string;
  chequeoItemId: string | null;
  // Direct link to the service, independent of the checklist: a falla
  // spotted a day or three later attaches here so it still counts for the
  // lavadores of that chequeo. See 0021_fallas_chequeo_id.sql.
  chequeoId: string | null;
  vehiculoId: string | null;
  equipoId: string | null;
  productoId: string | null;
}
