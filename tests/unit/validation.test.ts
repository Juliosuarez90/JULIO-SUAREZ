import { describe, it, expect } from "vitest";
import { fallaSchema, iniciarChequeoSchema, completarChecklistSchema } from "@/lib/domain/validation";

describe("fallaSchema", () => {
  it("rejects a falla without a description", () => {
    const result = fallaSchema.safeParse({
      descripcion: "",
      chequeoItemId: null,
      chequeoId: null,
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
      chequeoId: null,
      vehiculoId: "veh-1",
      equipoId: null,
      productoId: null,
    });
    expect(result.success).toBe(true);
  });
});

describe("iniciarChequeoSchema", () => {
  const basePayload = {
    vehiculoId: "veh-1",
    tipoServicio: "completo",
    registradoPor: "user-1",
    lavadores: ["lavador-1"],
    encargadoId: "encargado-1",
  };

  it("accepts a valid payload without notasPertenencias", () => {
    const result = iniciarChequeoSchema.safeParse(basePayload);
    expect(result.success).toBe(true);
  });

  it("rejects a payload with zero lavadores", () => {
    const result = iniciarChequeoSchema.safeParse({ ...basePayload, lavadores: [] });
    expect(result.success).toBe(false);
  });

  it("rejects a payload with a blank encargadoId", () => {
    const result = iniciarChequeoSchema.safeParse({ ...basePayload, encargadoId: "" });
    expect(result.success).toBe(false);
  });
});

// Builds a valid completarChecklistSchema payload: 14 checklist items, all
// "excelente". Tests override the item at `overrideIndex` to exercise the
// "corregir" branch.
function buildChecklistPayload(overrideIndex?: number, overrideItem?: Record<string, unknown>) {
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

  return { items };
}

describe("completarChecklistSchema", () => {
  it("rejects a corregir item with a blank descripcionFalla", () => {
    const payload = buildChecklistPayload(0, {
      resultado: "corregir",
      descripcionFalla: "",
    });
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("rejects a corregir item with a missing descripcionFalla", () => {
    const payload = buildChecklistPayload(0, {
      resultado: "corregir",
    });
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it("accepts a corregir item with a non-empty descripcionFalla", () => {
    const payload = buildChecklistPayload(0, {
      resultado: "corregir",
      descripcionFalla: "Rayón en el guardafango",
    });
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it("accepts an all-excelente checklist with no descripcionFalla anywhere", () => {
    const payload = buildChecklistPayload();
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it("rejects a checklist with fewer than 14 items", () => {
    const payload = { items: buildChecklistPayload().items.slice(0, 13) };
    const result = completarChecklistSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });
});
