"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { crearChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { ChecklistForm } from "@/components/ChecklistForm";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [tipoServicio, setTipoServicio] = useState("");
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden").then(
      setPuntos
    );
  }, []);

  async function handleChecklistSubmit(items: ChequeoItemInput[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const chequeoId = await crearChequeo(supabase, {
        vehiculoId,
        tipoServicio,
        registradoPor: user.id,
        lavadores,
        items,
      });
      router.push(`/chequeos/${chequeoId}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
      <div>
        <label htmlFor="tipoServicio">Tipo de servicio</label>
        <input
          id="tipoServicio"
          value={tipoServicio}
          onChange={(e) => setTipoServicio(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && tipoServicio && lavadores.length > 0 && (
        <ChecklistForm puntos={puntos} onSubmit={handleChecklistSubmit} />
      )}
    </main>
  );
}
