"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarFallasDeChequeo } from "@/lib/domain/fallas";
import { FallaForm } from "@/components/FallaForm";
import { FallaEditor } from "@/components/FallaEditor";
import type { FallaDeChequeo } from "@/lib/domain/fallas";

interface FallasDeChequeoProps {
  chequeoId: string;
  vehiculoId: string;
}

export function FallasDeChequeo({ chequeoId, vehiculoId }: FallasDeChequeoProps) {
  const [fallas, setFallas] = useState<FallaDeChequeo[]>([]);
  const [agregando, setAgregando] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Bumping this re-runs the effect below; the fetch itself stays inside the
  // effect so nothing calls setState synchronously from the effect body.
  const [version, setVersion] = useState(0);
  const recargar = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelado = false;

    async function cargar() {
      try {
        const supabase = createBrowserSupabaseClient();
        const lista = await listarFallasDeChequeo(supabase, chequeoId);
        if (!cancelado) setFallas(lista);
      } catch {
        if (!cancelado) setError("No se pudieron cargar las fallas de este chequeo");
      } finally {
        if (!cancelado) setCargando(false);
      }
    }

    cargar();
    return () => {
      cancelado = true;
    };
  }, [chequeoId, version]);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-medium">Fallas</h2>
        {!agregando && (
          <button
            type="button"
            onClick={() => setAgregando(true)}
            className="rounded bg-red-600 px-3 py-1 text-sm text-white"
          >
            Agregar falla
          </button>
        )}
      </div>

      {agregando && (
        <FallaForm
          vehiculoId={vehiculoId}
          chequeoItemId={null}
          chequeoId={chequeoId}
          onCreated={() => {
            setAgregando(false);
            recargar();
          }}
        />
      )}

      {error && <p className="text-red-600">{error}</p>}

      {cargando ? (
        <p className="text-sm text-gray-600">Cargando fallas...</p>
      ) : fallas.length === 0 ? (
        <p className="text-sm text-gray-600">Este chequeo no tiene fallas registradas.</p>
      ) : (
        <ul className="divide-y">
          {fallas.map((falla) => (
            <FallaEditor key={falla.id} falla={falla} onActualizada={recargar} />
          ))}
        </ul>
      )}
    </section>
  );
}
