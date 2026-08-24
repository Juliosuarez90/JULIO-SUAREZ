import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { buildMovimientosExcelWorkbook } from "@/lib/export/exportMovimientosProducto";

describe("buildMovimientosExcelWorkbook", () => {
  it("produces a workbook with one row per movimiento plus the header", () => {
    const workbook = buildMovimientosExcelWorkbook([
      {
        fecha: "2026-08-01T10:00:00Z",
        productoNombre: "Jabón",
        unidadMedida: "ml",
        tipo: "entrada",
        cantidad: 20,
      },
      {
        fecha: "2026-08-02T10:00:00Z",
        productoNombre: "Jabón",
        unidadMedida: "ml",
        tipo: "salida",
        cantidad: 5,
      },
    ]);

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Producto: "Jabón", Tipo: "Entrada", Cantidad: 20, Unidad: "ml" });
    expect(rows[1]).toMatchObject({ Producto: "Jabón", Tipo: "Salida", Cantidad: 5, Unidad: "ml" });
  });
});
