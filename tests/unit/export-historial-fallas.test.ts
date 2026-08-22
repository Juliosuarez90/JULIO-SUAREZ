import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { buildExcelWorkbook } from "@/lib/export/exportHistorialFallas";

describe("buildExcelWorkbook", () => {
  it("produces a workbook with one row per falla plus the header", () => {
    const workbook = buildExcelWorkbook([
      {
        id: "1",
        descripcion: "Rayón en la puerta",
        fecha: "2026-08-01T10:00:00Z",
        estado: "abierta",
        vehiculoId: "veh-1",
        equipoId: null,
      },
    ]);

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ Descripción: "Rayón en la puerta", Estado: "abierta" });
  });
});
