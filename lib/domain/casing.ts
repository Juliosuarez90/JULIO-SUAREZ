// Postgres columns are snake_case (marca_modelo, unidad_medida, stock_actual, ...)
// while the domain types (Vehiculo, Producto, Equipo, PuntoChecklist) are
// camelCase. listarActivos() in lib/domain/catalogos.ts applies this mapping
// itself at the Postgres→domain boundary, so its callers always receive
// camelCase objects; other query helpers that select raw rows directly (e.g.
// productosBajoStockMinimo in lib/domain/reportes.ts) call it themselves.
// Re-mapping an already-camelCase object is a no-op, since its keys contain no
// underscores.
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
