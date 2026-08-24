"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem } from "@/lib/domain/catalogos";
import type { Lavador } from "@/lib/domain/types";

interface LavadoresPickerProps {
  value: string[];
  onChange: (lavadorIds: string[]) => void;
}

export function LavadoresPicker({ value, onChange }: LavadoresPickerProps) {
  const [lavadores, setLavadores] = useState<Lavador[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");

  async function cargar() {
    const supabase = createBrowserSupabaseClient();
    try {
      const data = await listarActivos<Lavador>(supabase.from.bind(supabase), "lavadores", "nombre");
      setLavadores(data);
    } catch {
      setError("No se pudieron cargar los lavadores, recarga la página");
    }
  }

  useEffect(() => {
    // Fetch-on-mount from Supabase (an external system), the case the React
    // docs call out as a legitimate use of setState inside an effect:
    // https://react.dev/learn/you-might-not-need-an-effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, []);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  async function handleGuardarNuevo(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoNombre.trim()) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const creado = await crearItem(supabase.from.bind(supabase), "lavadores", {
        nombre: nuevoNombre.trim(),
        activo: true,
      });
      await cargar();
      // crearItem's return type mirrors the inserted `valores`, but Supabase's
      // .select().single() response actually includes the DB-generated `id`.
      onChange([...value, (creado as unknown as Lavador).id]);
      setNuevoNombre("");
      setAgregando(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <fieldset>
      <legend>Lavadores</legend>
      {error && <p className="text-red-600">{error}</p>}
      {!error && lavadores.length === 0 && (
        <p className="text-sm text-gray-600">No hay lavadores registrados.</p>
      )}
      {lavadores.map((l) => (
        <label key={l.id} className="mr-4 block">
          <input type="checkbox" checked={value.includes(l.id)} onChange={() => toggle(l.id)} />
          {` ${l.nombre}`}
        </label>
      ))}
      <button
        type="button"
        onClick={() => setAgregando(!agregando)}
        className="mt-1 rounded border px-3 py-1"
        title="Agregar lavador"
      >
        +
      </button>
      {agregando && (
        <form onSubmit={handleGuardarNuevo} className="mt-2 flex items-end gap-2">
          <div>
            <label htmlFor="nuevoLavador">Nuevo lavador</label>
            <input
              id="nuevoLavador"
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="mt-1 rounded border p-2"
            />
          </div>
          <button type="submit" className="rounded bg-brand px-3 py-2 font-medium text-black hover:bg-brand-dark">
            Guardar
          </button>
        </form>
      )}
    </fieldset>
  );
}
