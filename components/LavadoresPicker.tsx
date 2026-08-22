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

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    supabase.from("usuarios_publicos").select("id, email").then(({ data }) => {
      setLavadores((data as Lavador[]) ?? []);
    });
  }, []);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  return (
    <fieldset>
      <legend>Lavadores</legend>
      {lavadores.map((l) => (
        <label key={l.id} className="mr-4 block">
          <input type="checkbox" checked={value.includes(l.id)} onChange={() => toggle(l.id)} />
          {` ${l.email}`}
        </label>
      ))}
    </fieldset>
  );
}
