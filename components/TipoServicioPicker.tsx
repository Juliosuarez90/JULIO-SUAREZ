"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem } from "@/lib/domain/catalogos";
import type { TipoServicio } from "@/lib/domain/types";

interface TipoServicioPickerProps {
  value: string;
  onChange: (nombre: string) => void;
}

export function TipoServicioPicker({ value, onChange }: TipoServicioPickerProps) {
  const [tipos, setTipos] = useState<TipoServicio[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    const supabase = createBrowserSupabaseClient();
    try {
      const data = await listarActivos<TipoServicio>(
        supabase.from.bind(supabase),
        "tipos_servicio",
        "nombre"
      );
      setTipos(data);
    } catch {
      setError("No se pudieron cargar los tipos de servicio");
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
      const creado = await crearItem(supabase.from.bind(supabase), "tipos_servicio", {
        nombre: nuevoNombre.trim(),
        activo: true,
      });
      await cargar();
      onChange(creado.nombre as string);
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
          <label htmlFor="tipoServicio">Tipo de servicio</label>
          <select
            id="tipoServicio"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un tipo de servicio</option>
            {tipos.map((t) => (
              <option key={t.id} value={t.nombre}>
                {t.nombre}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setAgregando(!agregando)}
          className="rounded border px-3 py-2"
          title="Agregar tipo de servicio"
        >
          +
        </button>
      </div>
      {agregando && (
        <form onSubmit={handleGuardarNuevo} className="mt-2 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="nuevoTipoServicio">Nuevo tipo de servicio</label>
            <input
              id="nuevoTipoServicio"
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
