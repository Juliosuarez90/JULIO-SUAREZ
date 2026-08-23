import { describe, it, expect } from "vitest";
import { fallaSchema, crearChequeoSchema } from "@/lib/domain/validation";

describe("fallaSchema", () => {
  it("rejects a falla without a description", () => {
    const result = fallaSchema.safeParse({
      descripcion: "",
      chequeoItemId: null,
      vehiculoId: "veh-1",
      equipoId: null,
      productoId: null,
    });
    expect(result.success).toBe(false);
  });

  it("accepts a falla with a description", () => {
    const result = fallaSchema.safeParse({
      descripcion: "Rayón profundo en la puerta izquierda",
      chequeoItemId: "item-1",
      vehiculoId: "veh-1",
      equipoId: null,
      productoId: null,
    });
    expect(result.success).toBe(true);
  });
});

// Builds a valid base payload for crearChequeoSchema: 14 checklist items, all "excelente".
// Tests override the item at `overrideIndex` to exercise the "corregir" branch.
function buildChequeoPayload(overrideIndex?: number, overrideItem?: Record<string, unknown>) {
  const items = Array.from({ length: 14 }, (_, index) => {
    if (overrideIndex !== undefined && index === overrideIndex) {
      return {
        puntoChecklistId: `punto-${index + 1}`,
        resultado: "excelente",
        ...overrideItem,
      };
    }
    return {
      puntoChecklistId: `punto-${index + 1}`,
      resultado: "excelente",
    };
  });

  return {
    vehiculoId: "veh-1",
    tipoServicio: "completo",
    registradoPor: "user-1",
    lavadores: ["lavador-1"],
    encargadoId: "encargado-1",
    items,
  };
}

describe("crearChequeoSchema", () => {
  it("rejects a corregir item with a blank descripcionFalla", () => {
    const payload = buildChequeoPayload(0, {
      resultado: "corregir",
      descripcionFalla: "",
    });
    const result = crearChequeoSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("rejects a corregir item with a missing descripcionFalla", () => {
    const payload = buildChequeoPayload(0, {
      resultado: "corregir",
    });
    const result = crearChequeoSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("accepts a corregir item with a non-empty descripcionFalla", () => {
    const payload = buildChequeoPayload(0, {
      resultado: "corregir",
      descripcionFalla: "Rayón en el guardafango",
    });
    const result = crearChequeoSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it("accepts an all-excelente chequeo with no descripcionFalla anywhere", () => {
    const payload = buildChequeoPayload();
    const result = crearChequeoSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });
});
