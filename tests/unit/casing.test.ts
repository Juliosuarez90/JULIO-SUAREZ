import { describe, it, expect } from "vitest";
import { snakeToCamel, mapRowToCamelCase } from "@/lib/domain/casing";

describe("snakeToCamel", () => {
  it("converts a single-underscore key", () => {
    expect(snakeToCamel("marca_modelo")).toBe("marcaModelo");
  });

  it("converts a key with multiple underscores", () => {
    expect(snakeToCamel("stock_minimo")).toBe("stockMinimo");
    expect(snakeToCamel("unidad_medida")).toBe("unidadMedida");
  });

  it("leaves a key with no underscore unchanged", () => {
    expect(snakeToCamel("id")).toBe("id");
    expect(snakeToCamel("nombre")).toBe("nombre");
    expect(snakeToCamel("activo")).toBe("activo");
  });

  it("converts created_at (a column present on every catalog table)", () => {
    expect(snakeToCamel("created_at")).toBe("createdAt");
  });
});

describe("mapRowToCamelCase", () => {
  it("maps every snake_case DB column used by the four catalog tables to camelCase", () => {
    // Mirrors a raw row shape as returned by listarActivos() for
    // vehiculos/productos/equipos/puntos_checklist combined.
    const row = {
      id: "v1",
      placa: "ABC-123",
      marca_modelo: "Toyota Corolla",
      tipo: "sedan",
      nombre: "Cera",
      unidad_medida: "litros",
      stock_actual: 5,
      stock_minimo: 1,
      descripcion: null,
      orden: 3,
      activo: true,
      created_at: "2026-01-01T00:00:00.000Z",
    };

    const result = mapRowToCamelCase<Record<string, unknown>>(row);

    expect(result).toEqual({
      id: "v1",
      placa: "ABC-123",
      marcaModelo: "Toyota Corolla",
      tipo: "sedan",
      nombre: "Cera",
      unidadMedida: "litros",
      stockActual: 5,
      stockMinimo: 1,
      descripcion: null,
      orden: 3,
      activo: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("does not mutate the original row", () => {
    const row = { marca_modelo: "Honda Civic" };
    mapRowToCamelCase(row);
    expect(row).toEqual({ marca_modelo: "Honda Civic" });
  });

  it("preserves values of every type (string, number, boolean, null)", () => {
    const row = { stock_actual: 0, activo: false, descripcion: null, nombre: "" };
    expect(mapRowToCamelCase(row)).toEqual({
      stockActual: 0,
      activo: false,
      descripcion: null,
      nombre: "",
    });
  });

  it("round-trips a vehiculo row the way vehiculos/page.tsx's renderFila consumes it", () => {
    const row = { id: "v1", placa: "SMK-1", marca_modelo: "Toyota Corolla", tipo: "sedan", activo: true };
    const vehiculo = mapRowToCamelCase<{ placa: string; marcaModelo: string }>(row);
    expect(`${vehiculo.placa} — ${vehiculo.marcaModelo}`).toBe("SMK-1 — Toyota Corolla");
  });
});
