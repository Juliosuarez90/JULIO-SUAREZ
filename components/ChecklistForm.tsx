"use client";

import { useState } from "react";
import type { ChequeoItemInput, PuntoChecklist, ResultadoChecklist } from "@/lib/domain/types";

interface ChecklistFormProps {
  puntos: PuntoChecklist[];
  onSubmit: (items: ChequeoItemInput[]) => void;
  disabled?: boolean;
}

export function ChecklistForm({ puntos, onSubmit, disabled = false }: ChecklistFormProps) {
  const [resultados, setResultados] = useState<Record<string, ResultadoChecklist>>(
    Object.fromEntries(puntos.map((p) => [p.id, "excelente" as const]))
  );
  const [pertenencias, setPertenencias] = useState<Record<string, string>>({});
  const [descripcionesFalla, setDescripcionesFalla] = useState<Record<string, string>>({});

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const items: ChequeoItemInput[] = puntos.map((p) => ({
      puntoChecklistId: p.id,
      resultado: resultados[p.id],
      notaPertenencias: pertenencias[p.id] || undefined,
      descripcionFalla: descripcionesFalla[p.id] || undefined,
    }));
    onSubmit(items);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {puntos.map((punto) => (
        <fieldset key={punto.id} className="rounded border p-3">
          <legend className="font-medium">{punto.nombre}</legend>
          <label className="mr-4">
            <input
              type="radio"
              name={`resultado-${punto.id}`}
              checked={resultados[punto.id] === "excelente"}
              onChange={() => setResultados({ ...resultados, [punto.id]: "excelente" })}
            />
            {` Excelente ${punto.nombre}`}
          </label>
          <label>
            <input
              type="radio"
              name={`resultado-${punto.id}`}
              checked={resultados[punto.id] === "corregir"}
              onChange={() => setResultados({ ...resultados, [punto.id]: "corregir" })}
            />
            {` Corregir ${punto.nombre}`}
          </label>
          {resultados[punto.id] === "corregir" && (
            <div>
              <label htmlFor={`descripcion-falla-${punto.id}`}>{`Descripción de la falla ${punto.nombre}`}</label>
              <textarea
                id={`descripcion-falla-${punto.id}`}
                required
                value={descripcionesFalla[punto.id] ?? ""}
                onChange={(e) =>
                  setDescripcionesFalla({ ...descripcionesFalla, [punto.id]: e.target.value })
                }
                className="mt-1 w-full rounded border p-1"
              />
            </div>
          )}
          <div>
            <label htmlFor={`pertenencias-${punto.id}`}>Pertenencias encontradas</label>
            <input
              id={`pertenencias-${punto.id}`}
              type="text"
              value={pertenencias[punto.id] ?? ""}
              onChange={(e) => setPertenencias({ ...pertenencias, [punto.id]: e.target.value })}
              className="mt-1 w-full rounded border p-1"
            />
          </div>
        </fieldset>
      ))}
      <button type="submit" disabled={disabled} className="rounded bg-blue-600 px-4 py-2 text-white">
        Guardar chequeo
      </button>
    </form>
  );
}
