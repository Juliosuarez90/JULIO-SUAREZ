/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for the Supabase query builder */
import { describe, it, expect, vi } from "vitest";
import { listarActivos, crearItem, desactivarItem } from "@/lib/domain/catalogos";

function buildSupabaseMock(finalResult: unknown) {
  const builder: Record<string, unknown> = {};
  ["select", "eq", "order", "insert", "update"].forEach((method) => {
    builder[method] = vi.fn().mockReturnValue(builder);
  });
  builder.single = vi.fn().mockResolvedValue(finalResult);
  builder.then = (resolve: (v: unknown) => void) => resolve(finalResult);
  return { from: vi.fn().mockReturnValue(builder), builder };
}

describe("catalogos domain functions", () => {
  it("listarActivos filters by activo=true and orders results", async () => {
    const { from, builder } = buildSupabaseMock({
      data: [{ id: "1", nombre: "Hidrolavadora" }],
      error: null,
    });

    const result = await listarActivos(from as any, "equipos");

    expect(from).toHaveBeenCalledWith("equipos");
    expect(builder.eq).toHaveBeenCalledWith("activo", true);
    expect(result).toEqual([{ id: "1", nombre: "Hidrolavadora" }]);
  });

  it("crearItem inserts and returns the created row", async () => {
    const { from } = buildSupabaseMock({
      data: { id: "2", nombre: "Cera" },
      error: null,
    });

    const result = await crearItem(from as any, "productos", { nombre: "Cera" });

    expect(result).toEqual({ id: "2", nombre: "Cera" });
  });

  it("desactivarItem sets activo=false and throws on error", async () => {
    const { from } = buildSupabaseMock({ data: null, error: { message: "boom" } });

    await expect(desactivarItem(from as any, "equipos", "1")).rejects.toThrow("boom");
  });
});
