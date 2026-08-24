"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { completarChecklistChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { ChecklistForm } from "@/components/ChecklistForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { BackLink } from "@/components/BackLink";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

interface ChequeoResumen {
  placa: string;
  tipoServicio: string;
}

export default function CompletarChecklistPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const { chequeoId } = useParams<{ chequeoId: string }>();
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [chequeo, setChequeo] = useState<ChequeoResumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden")
      .then(setPuntos)
      .catch(() => setError("No se pudieron cargar los puntos del checklist"));

    async function cargarChequeo() {
      try {
        const { data, error: chequeoError } = await supabase
          .from("chequeos")
          .select("tipo_servicio, vehiculos(placa)")
          .eq("id", chequeoId)
          .single();
        if (chequeoError || !data) {
          setError("No se pudo cargar el chequeo");
          return;
        }
        const fila = data as unknown as {
          tipo_servicio: string;
          vehiculos: { placa: string } | null;
        };
        setChequeo({
          placa: fila.vehiculos?.placa ?? "—",
          tipoServicio: fila.tipo_servicio,
        });
      } catch {
        setError("No se pudo cargar el chequeo");
      }
    }
    cargarChequeo();
  }, [chequeoId]);

  async function handleSubmit(items: ChequeoItemInput[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await completarChecklistChequeo(supabase, chequeoId, user.id, items);
      router.push("/reportes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Completar checklist</h1>
      <p className="text-sm text-gray-600">
        {chequeo ? `${chequeo.placa} — ${chequeo.tipoServicio}` : "Cargando chequeo..."}
      </p>
      {error && <p className="text-red-600">{error}</p>}
      {puntos.length > 0 ? (
        <ChecklistForm puntos={puntos} onSubmit={submitOnce} disabled={submitting} />
      ) : (
        <p className="text-sm text-gray-600">Cargando checklist...</p>
      )}
    </main>
  );
}
