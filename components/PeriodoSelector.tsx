"use client";

import { useRouter, useSearchParams } from "next/navigation";

const OPCIONES: { valor: string; etiqueta: string }[] = [
  { valor: "hoy", etiqueta: "Hoy" },
  { valor: "semana", etiqueta: "Esta semana" },
  { valor: "mes", etiqueta: "Este mes" },
  { valor: "anio", etiqueta: "Este año" },
];

export function PeriodoSelector() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodoActivo = searchParams.get("periodo") ?? "mes";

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
              ? "rounded bg-blue-600 px-3 py-1 text-white"
              : "rounded border px-3 py-1"
          }
        >
          {op.etiqueta}
        </button>
      ))}
    </div>
  );
}
