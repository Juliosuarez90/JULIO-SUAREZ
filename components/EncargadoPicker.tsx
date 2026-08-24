"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem } from "@/lib/domain/catalogos";
import type { Encargado } from "@/lib/domain/types";

interface EncargadoPickerProps {
  value: string;
  onChange: (encargadoId: string) => void;
}

export function EncargadoPicker({ value, onChange }: EncargadoPickerProps) {
  const [encargados, setEncargados] = useState<Encargado[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    const supabase = createBrowserSupabaseClient();
    try {
      const data = await listarActivos<Encargado>(
        supabase.from.bind(supabase),
        "encargados",
        "nombre"
      );
      setEncargados(data);
    } catch {
      setError("No se pudieron cargar los encargados");
    }
  }

  useEffect(() => {
    // Fetch-on-mount from Supabase (an external system), the case the React
    // docs call out as a legitimate use of setState inside an effect:
    // https://react.dev/learn/you-might-not-need-an-effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, []);

  async function handleGuardarNuevo(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevoNombre.trim()) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const creado = await crearItem(supabase.from.bind(supabase), "encargados", {
        nombre: nuevoNombre.trim(),
        activo: true,
      });
      await cargar();
      // crearItem's return type mirrors the inserted `valores`, but Supabase's
      // .select().single() response actually includes the DB-generated `id`.
      onChange((creado as unknown as Encargado).id);
      setNuevoNombre("");
      setAgregando(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="encargado">Encargado</label>
          <select
            id="encargado"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un encargado</option>
            {encargados.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setAgregando(!agregando)}
          className="rounded border px-3 py-2"
          title="Agregar encargado"
        >
          +
        </button>
      </div>
      {agregando && (
        <form onSubmit={handleGuardarNuevo} className="mt-2 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="nuevoEncargado">Nuevo encargado</label>
            <input
              id="nuevoEncargado"
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="mt-1 w-full rounded border p-2"
            />
          </div>
          <button type="submit" className="rounded bg-brand px-3 py-2 font-medium text-black hover:bg-brand-dark">
            Guardar
          </button>
        </form>
      )}
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
