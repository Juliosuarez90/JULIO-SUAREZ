"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

interface Lavador {
  id: string;
  email: string;
}

interface LavadoresPickerProps {
  value: string[];
  onChange: (lavadorIds: string[]) => void;
}

export function LavadoresPicker({ value, onChange }: LavadoresPickerProps) {
  const [lavadores, setLavadores] = useState<Lavador[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    // The whole chequeo flow is gated on lavadores.length > 0, so a swallowed
    // failure here locks the form shut with no on-screen explanation.
    supabase
      .from("usuarios_publicos")
      .select("id, email")
      .then(
        ({ data, error }) => {
          if (error) {
            setError("No se pudieron cargar los lavadores, recarga la página");
            return;
          }
          setLavadores((data as Lavador[]) ?? []);
        },
        () => setError("No se pudieron cargar los lavadores, recarga la página")
      );
  }, []);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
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
          {` ${l.email}`}
        </label>
      ))}
    </fieldset>
  );
}
