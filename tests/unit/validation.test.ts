import { describe, it, expect } from "vitest";
import { fallaSchema } from "@/lib/domain/validation";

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
