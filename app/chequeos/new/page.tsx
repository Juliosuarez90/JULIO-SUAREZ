"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { crearChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { EncargadoPicker } from "@/components/EncargadoPicker";
import { ChecklistForm } from "@/components/ChecklistForm";
import { TipoServicioPicker } from "@/components/TipoServicioPicker";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";
import { BackLink } from "@/components/BackLink";
import type { ChequeoItemInput, PuntoChecklist } from "@/lib/domain/types";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", { tipoServicio: "" });
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [encargadoId, setEncargadoId] = useState("");
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden")
      .then(setPuntos)
      .catch(() => setError("No se pudieron cargar los puntos del checklist"));
  }, []);

  async function handleChecklistSubmit(items: ChequeoItemInput[], notasPertenencias?: string) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: draft.tipoServicio,
        registradoPor: user.id,
        lavadores,
        encargadoId,
        items,
        notasPertenencias,
      });
      clearDraft();
      // No hay página de detalle de chequeo en v1; los reportes son el lugar
      // donde el trabajo recién registrado queda reflejado. El registro de
      // productos lo hace la cajera por separado, desde /productos/registrar.
      router.push("/reportes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting: submittingChecklist, run: submitChecklistOnce } =
    useSubmitOnce(handleChecklistSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
      <TipoServicioPicker
        value={draft.tipoServicio}
        onChange={(nombre) => setDraft({ tipoServicio: nombre })}
      />
      <EncargadoPicker value={encargadoId} onChange={setEncargadoId} />
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && draft.tipoServicio && encargadoId && lavadores.length > 0 && (
        <ChecklistForm puntos={puntos} onSubmit={submitChecklistOnce} disabled={submittingChecklist} />
      )}
    </main>
  );
}
