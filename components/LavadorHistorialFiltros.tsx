"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { PERIODOS_VALIDOS, type Periodo } from "@/lib/domain/periodo";
import type { Lavador } from "@/lib/domain/types";

const OPCIONES_PERIODO: { valor: Periodo; etiqueta: string }[] = [
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "semana", etiqueta: "Esta semana" },
  { valor: "mes", etiqueta: "Este mes" },
  { valor: "anio", etiqueta: "Este año" },
];

export function LavadorHistorialFiltros({ lavadores }: { lavadores: Lavador[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const lavadorId = searchParams.get("lavadorId") ?? "";
  const periodoParam = searchParams.get("periodo") ?? "";
  // Same fallback as PeriodoSelector: calcularRangoPeriodo treats any
  // unrecognized value as "mes", so the highlighted button has to agree
  // with the period the page actually renders.
  const periodoActivo: Periodo = (PERIODOS_VALIDOS as readonly string[]).includes(periodoParam)
    ? (periodoParam as Periodo)
    : "mes";

  function navegar(nuevoLavadorId: string, nuevoPeriodo: Periodo) {
    const params = new URLSearchParams();
    if (nuevoLavadorId) params.set("lavadorId", nuevoLavadorId);
    params.set("periodo", nuevoPeriodo);
    router.push(`/reportes/lavadores?${params.toString()}`);
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="lavador-filtro">Lavador</label>
        <select
          id="lavador-filtro"
          value={lavadorId}
          onChange={(e) => navegar(e.target.value, periodoActivo)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Seleccione un lavador</option>
          {lavadores.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nombre}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        {OPCIONES_PERIODO.map((op) => (
          <button
            key={op.valor}
            type="button"
            aria-pressed={op.valor === periodoActivo}
            onClick={() => navegar(lavadorId, op.valor)}
            className={
              op.valor === periodoActivo
                ? "rounded bg-brand px-3 py-1 font-medium text-black"
                : "rounded border px-3 py-1"
            }
          >
            {op.etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}
