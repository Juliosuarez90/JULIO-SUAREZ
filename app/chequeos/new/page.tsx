"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { iniciarChequeo } from "@/lib/domain/chequeos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { EncargadoPicker } from "@/components/EncargadoPicker";
import { TipoServicioPicker } from "@/components/TipoServicioPicker";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";
import { BackLink } from "@/components/BackLink";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", {
    tipoServicio: "",
    notasPertenencias: "",
  });
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [encargadoId, setEncargadoId] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function iniciar() {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await iniciarChequeo(supabase, {
        vehiculoId,
        tipoServicio: draft.tipoServicio,
        registradoPor: user.id,
        lavadores,
        encargadoId,
        notasPertenencias: draft.notasPertenencias || undefined,
      });
      clearDraft();
      router.push("/chequeos/pendientes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: iniciarOnce } = useSubmitOnce(iniciar);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    iniciarOnce();
  }

  const puedeIniciar = Boolean(
    vehiculoId && draft.tipoServicio && encargadoId && lavadores.length > 0
  );

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
        <TipoServicioPicker
          value={draft.tipoServicio}
          onChange={(nombre) => setDraft({ ...draft, tipoServicio: nombre })}
        />
        <EncargadoPicker value={encargadoId} onChange={setEncargadoId} />
        <LavadoresPicker value={lavadores} onChange={setLavadores} />
        <div>
          <label htmlFor="notas-pertenencias">Pertenencias encontradas</label>
          <textarea
            id="notas-pertenencias"
            value={draft.notasPertenencias}
            onChange={(e) => setDraft({ ...draft, notasPertenencias: e.target.value })}
            className="mt-1 w-full rounded border p-1"
          />
        </div>
        {error && <p className="text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={!puedeIniciar || submitting}
          className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark disabled:opacity-50"
        >
          Iniciar chequeo
        </button>
      </form>
    </main>
  );
}
