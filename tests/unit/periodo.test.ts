import { describe, it, expect } from "vitest";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";

// calcularRangoPeriodo pins its calendar math to America/Caracas (a fixed
// UTC-4 offset, no DST since 2016), regardless of the test runner's ambient
// local timezone. So every fixture here is a UTC instant with its
// corresponding Caracas wall-clock time spelled out, and every assertion
// is a UTC instant too (Caracas midnight == 04:00 UTC).
//
// Fixture: 2026-08-23T19:30:00Z = 2026-08-23 15:30 in Caracas (still
// Sunday). The Monday of that Caracas week is 2026-08-17, so Caracas
// midnight on that date is 2026-08-17T04:00:00.000Z.
describe("calcularRangoPeriodo", () => {
  it("hoy: desde las 00:00 (Caracas) de hoy hasta ahora", () => {
    const ahora = new Date("2026-08-23T19:30:00Z"); // 2026-08-23 15:30 Caracas
    const { desde, hasta } = calcularRangoPeriodo("hoy", ahora);

    expect(desde).toBe("2026-08-23T04:00:00.000Z");
    expect(hasta).toBe(ahora.toISOString());
  });

  it("semana: desde el lunes 00:00 (Caracas) de esta semana hasta ahora", () => {
    // 2026-08-23 (Caracas) es domingo; el lunes de esa semana es 2026-08-17.
    const ahora = new Date("2026-08-23T19:30:00Z"); // 2026-08-23 15:30 Caracas
    const { desde } = calcularRangoPeriodo("semana", ahora);

    expect(desde).toBe("2026-08-17T04:00:00.000Z");
  });

  it("mes: desde el día 1 00:00 (Caracas) de este mes hasta ahora", () => {
    const ahora = new Date("2026-08-23T19:30:00Z"); // 2026-08-23 15:30 Caracas
    const { desde } = calcularRangoPeriodo("mes", ahora);

    expect(desde).toBe("2026-08-01T04:00:00.000Z");
  });

  it("anio: desde el 1 de enero 00:00 (Caracas) de este año hasta ahora", () => {
    const ahora = new Date("2026-08-23T19:30:00Z"); // 2026-08-23 15:30 Caracas
    const { desde } = calcularRangoPeriodo("anio", ahora);

    expect(desde).toBe("2026-01-01T04:00:00.000Z");
  });

  it("un valor desconocido cae al mismo cálculo que 'mes'", () => {
    const ahora = new Date("2026-08-23T19:30:00Z"); // 2026-08-23 15:30 Caracas
    const { desde: desdeDesconocido } = calcularRangoPeriodo("no-existe", ahora);
    const { desde: desdeMes } = calcularRangoPeriodo("mes", ahora);

    expect(desdeDesconocido).toBe(desdeMes);
  });

  it("hoy: cerca de la medianoche Caracas no se corre al día del servidor en UTC", () => {
    // 2026-08-24T03:30:00Z = 2026-08-23 23:30 en Caracas (aún 23 de agosto).
    // Un cálculo en hora local del servidor (si corriera en UTC) creería
    // que ya es 24 de agosto — este caso prueba que no pasa.
    const ahora = new Date("2026-08-24T03:30:00Z");
    const { desde } = calcularRangoPeriodo("hoy", ahora);

    expect(desde).toBe("2026-08-23T04:00:00.000Z");
  });
});
