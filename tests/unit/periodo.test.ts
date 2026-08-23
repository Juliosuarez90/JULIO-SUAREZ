import { describe, it, expect } from "vitest";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";

describe("calcularRangoPeriodo", () => {
  it("hoy: desde las 00:00 de hoy hasta ahora", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde, hasta } = calcularRangoPeriodo("hoy", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-08-23T00:00:00").toISOString());
    expect(new Date(hasta).toISOString()).toBe(ahora.toISOString());
  });

  it("semana: desde el lunes 00:00 de esta semana hasta ahora", () => {
    // 2026-08-23 es domingo; el lunes de esa semana es 2026-08-17.
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde } = calcularRangoPeriodo("semana", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-08-17T00:00:00").toISOString());
  });

  it("mes: desde el día 1 00:00 de este mes hasta ahora", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde } = calcularRangoPeriodo("mes", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-08-01T00:00:00").toISOString());
  });

  it("anio: desde el 1 de enero 00:00 de este año hasta ahora", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde } = calcularRangoPeriodo("anio", ahora);

    expect(new Date(desde).toISOString()).toBe(new Date("2026-01-01T00:00:00").toISOString());
  });

  it("un valor desconocido cae al mismo cálculo que 'mes'", () => {
    const ahora = new Date("2026-08-23T15:30:00");
    const { desde: desdeDesconocido } = calcularRangoPeriodo("no-existe", ahora);
    const { desde: desdeMes } = calcularRangoPeriodo("mes", ahora);

    expect(desdeDesconocido).toBe(desdeMes);
  });
});
