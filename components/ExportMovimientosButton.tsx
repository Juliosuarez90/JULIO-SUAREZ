"use client";

import * as XLSX from "xlsx";
import { buildMovimientosExcelWorkbook } from "@/lib/export/exportMovimientosProducto";
import type { MovimientoProducto } from "@/lib/domain/reportes";

export function ExportMovimientosButton({ movimientos }: { movimientos: MovimientoProducto[] }) {
  function exportarExcel() {
    const workbook = buildMovimientosExcelWorkbook(movimientos);
    XLSX.writeFile(workbook, "movimientos-productos.xlsx");
  }

  return (
    <button onClick={exportarExcel} className="rounded bg-green-600 px-3 py-1 text-white">
      Exportar Excel
    </button>
  );
}
