"use client";

import * as XLSX from "xlsx";
import { buildExcelWorkbook, buildPdfDocument } from "@/lib/export/exportHistorialFallas";
import type { FallaReporte } from "@/lib/domain/reportes";

export function ExportButtons({ fallas }: { fallas: FallaReporte[] }) {
  function exportarExcel() {
    const workbook = buildExcelWorkbook(fallas);
    XLSX.writeFile(workbook, "historial-fallas.xlsx");
  }

  function exportarPdf() {
    const doc = buildPdfDocument(fallas);
    doc.save("historial-fallas.pdf");
  }

  return (
    <div className="flex gap-2">
      <button onClick={exportarExcel} className="rounded bg-green-600 px-3 py-1 text-white">
        Exportar Excel
      </button>
      <button onClick={exportarPdf} className="rounded bg-gray-700 px-3 py-1 text-white">
        Exportar PDF
      </button>
    </div>
  );
}
