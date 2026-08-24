"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { PERIODOS_VALIDOS, type Periodo } from "@/lib/domain/periodo";

const OPCIONES: { valor: Periodo; etiqueta: string }[] = [
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "semana", etiqueta: "Esta semana" },
  { valor: "mes", etiqueta: "Este mes" },
  { valor: "anio", etiqueta: "Este año" },
];

export function PeriodoSelector() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodoParam = searchParams.get("periodo") ?? "";
  // calcularRangoPeriodo falls back to "mes" for any unrecognized value —
  // mirror that fallback here so the highlighted button always matches the
  // period the report actually renders (see final-review Finding 3).
  const periodoActivo: Periodo = (PERIODOS_VALIDOS as readonly string[]).includes(periodoParam)
    ? (periodoParam as Periodo)
    : "mes";

  return (
    <div className="flex gap-2">
      {OPCIONES.map((op) => (
        <button
          key={op.valor}
          type="button"
          aria-pressed={op.valor === periodoActivo}
          onClick={() => router.push(`/reportes?periodo=${op.valor}`)}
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
  );
}
