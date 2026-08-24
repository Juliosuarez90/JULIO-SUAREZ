"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { BackLink } from "@/components/BackLink";

interface CatalogoSoloLecturaProps<T extends { id: string }> {
  tabla: string;
  titulo: string;
  ordenarPor?: string;
  renderFila: (item: T) => string;
  nota?: string;
}

/**
 * Read-only sibling of `CatalogoManager`: same fetch-and-list behaviour, no
 * "Agregar" form and no "Desactivar" button.
 *
 * Used for `puntos_checklist`, whose row count is load-bearing —
 * `crearChequeoSchema` requires exactly 14 items, so adding or deactivating a
 * point through the UI would break every subsequent chequeo submission. The
 * spec marks this catalog as editable in a future version, not in v1, so it is
 * presented for viewing only. Kept as its own component so `CatalogoManager`'s
 * contract stays unchanged for the three genuinely editable catalogs.
 */
export function CatalogoSoloLectura<T extends { id: string }>({
  tabla,
  titulo,
  ordenarPor,
  renderFila,
  nota,
}: CatalogoSoloLecturaProps<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    // Fetch-on-mount from Supabase (an external system), the case the React
    // docs call out as a legitimate use of setState inside an effect:
    // https://react.dev/learn/you-might-not-need-an-effect
    listarActivos<T>(supabase.from.bind(supabase), tabla, ordenarPor)
      .then(setItems)
      .catch((err: Error) => setError(err.message));
  }, [tabla, ordenarPor]);

  return (
    <section className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="mb-4 text-lg font-semibold">{titulo}</h1>
      {nota && <p className="mb-4 text-sm text-gray-600">{nota}</p>}
      {error && <p className="mb-2 text-red-600">{error}</p>}
      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.id} className="py-2">
            {renderFila(item)}
          </li>
        ))}
      </ul>
    </section>
  );
}
