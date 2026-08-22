// Postgres columns are snake_case (marca_modelo, unidad_medida, stock_actual, ...)
// while the domain types (Vehiculo, Producto, Equipo, PuntoChecklist) are
// camelCase. listarActivos() in lib/domain/catalogos.ts returns raw rows as
// Supabase sends them, so consumers (CatalogoManager) map keys to camelCase
// once here, letting every renderFila callback (and the domain types
// themselves) stay camelCase throughout.
export function snakeToCamel(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
}

export function mapRowToCamelCase<T>(row: Record<string, unknown>): T {
  const mapped: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    mapped[snakeToCamel(key)] = row[key];
  }
  return mapped as T;
}
