"use client";

import { useState } from "react";
import type { ChequeoItemInput, PuntoChecklist, ResultadoChecklist } from "@/lib/domain/types";

interface ChecklistFormProps {
  puntos: PuntoChecklist[];
  onSubmit: (items: ChequeoItemInput[], notasPertenencias?: string) => void;
  disabled?: boolean;
}

export function ChecklistForm({ puntos, onSubmit, disabled = false }: ChecklistFormProps) {
  const [resultados, setResultados] = useState<Record<string, ResultadoChecklist>>(
    Object.fromEntries(puntos.map((p) => [p.id, "excelente" as const]))
  );
  const [descripcionesFalla, setDescripcionesFalla] = useState<Record<string, string>>({});
  const [notasPertenencias, setNotasPertenencias] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const items: ChequeoItemInput[] = puntos.map((p) => ({
      puntoChecklistId: p.id,
      resultado: resultados[p.id],
      descripcionFalla: descripcionesFalla[p.id] || undefined,
    }));
    onSubmit(items, notasPertenencias || undefined);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {puntos.map((punto) => (
        <fieldset key={punto.id} className="rounded border p-3">
          <legend className="font-medium">{punto.nombre}</legend>
          <div className="flex flex-wrap items-start gap-x-4">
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
          </div>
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
        </fieldset>
      ))}
      <div>
        <label htmlFor="notas-pertenencias">Pertenencias encontradas</label>
        <textarea
          id="notas-pertenencias"
          value={notasPertenencias}
          onChange={(e) => setNotasPertenencias(e.target.value)}
          className="mt-1 w-full rounded border p-1"
        />
      </div>
      <button
        type="submit"
        disabled={disabled}
        className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark"
      >
        Guardar chequeo
      </button>
    </form>
  );
}
