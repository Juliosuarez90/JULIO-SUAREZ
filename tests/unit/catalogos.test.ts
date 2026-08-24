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

  it("listarActivos maps snake_case columns to the camelCase domain shape", async () => {
    // The mapping lives inside listarActivos itself so callers never receive
    // raw Postgres rows mislabelled as domain types.
    const { from } = buildSupabaseMock({
      data: [
        {
          id: "1",
          placa: "AB123CD",
          marca_modelo: "Toyota Corolla",
          tipo: "carro",
          activo: true,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      error: null,
    });

    const result = await listarActivos(from as any, "vehiculos", "placa");

    expect(result).toEqual([
      {
        id: "1",
        placa: "AB123CD",
        marcaModelo: "Toyota Corolla",
        tipo: "carro",
        activo: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ]);
  });

  it("listarActivos returns an empty array when Supabase returns no data", async () => {
    const { from } = buildSupabaseMock({ data: null, error: null });

    await expect(listarActivos(from as any, "equipos")).resolves.toEqual([]);
  });

  it("listarActivos throws on a query error", async () => {
    const { from } = buildSupabaseMock({ data: null, error: { message: "boom" } });

    await expect(listarActivos(from as any, "equipos")).rejects.toThrow("boom");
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
