import * as XLSX from "xlsx";
import type { MovimientoProducto } from "@/lib/domain/reportes";

function toRow(m: MovimientoProducto) {
  return {
    Fecha: new Date(m.fecha).toLocaleDateString("es-VE", { timeZone: "America/Caracas" }),
    Producto: m.productoNombre,
    Tipo: m.tipo === "entrada" ? "Entrada" : "Salida",
    Cantidad: m.cantidad,
    Unidad: m.unidadMedida,
  };
}

export function buildMovimientosExcelWorkbook(movimientos: MovimientoProducto[]): XLSX.WorkBook {
  const sheet = XLSX.utils.json_to_sheet(movimientos.map(toRow));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Movimientos");
  return workbook;
}
