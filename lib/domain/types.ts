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

export interface CrearChequeoInput {
  vehiculoId: string;
  tipoServicio: string;
  registradoPor: string;
  lavadores: string[];
  encargadoId: string;
  items: ChequeoItemInput[];
  notasPertenencias?: string;
}

export interface FallaInput {
  descripcion: string;
  chequeoItemId: string | null;
  vehiculoId: string | null;
  equipoId: string | null;
  productoId: string | null;
}
