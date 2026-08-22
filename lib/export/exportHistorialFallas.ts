import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { FallaReporte } from "@/lib/domain/reportes";

function toRow(f: FallaReporte) {
  return {
    Fecha: new Date(f.fecha).toLocaleDateString("es-VE"),
    Descripción: f.descripcion,
    Estado: f.estado,
  };
}

export function buildExcelWorkbook(fallas: FallaReporte[]): XLSX.WorkBook {
  const sheet = XLSX.utils.json_to_sheet(fallas.map(toRow));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Fallas");
  return workbook;
}

export function buildPdfDocument(fallas: FallaReporte[]): jsPDF {
  const doc = new jsPDF();
  doc.text("Historial de fallas", 14, 16);
  autoTable(doc, {
    startY: 22,
    head: [["Fecha", "Descripción", "Estado"]],
    body: fallas.map((f) => [toRow(f).Fecha, toRow(f).Descripción, toRow(f).Estado]),
  });
  return doc;
}
