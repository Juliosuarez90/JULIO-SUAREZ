"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { crearChequeo } from "@/lib/domain/chequeos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { LavadoresPicker } from "@/components/LavadoresPicker";
import { ChecklistForm } from "@/components/ChecklistForm";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { useDraft } from "@/lib/forms/useDraft";
import type { ChequeoItemInput, Producto, PuntoChecklist } from "@/lib/domain/types";

export default function NuevoChequeoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [vehiculoId, setVehiculoId] = useState("");
  const [draft, setDraft, clearDraft] = useDraft("chequeo-nuevo", { tipoServicio: "" });
  const [lavadores, setLavadores] = useState<string[]>([]);
  const [puntos, setPuntos] = useState<PuntoChecklist[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [chequeoId, setChequeoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<PuntoChecklist>(supabase.from.bind(supabase), "puntos_checklist", "orden")
      .then(setPuntos)
      .catch(() => setError("No se pudieron cargar los puntos del checklist"));
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));
  }, []);

  async function handleChecklistSubmit(items: ChequeoItemInput[]) {
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const id = await crearChequeo(supabase, {
        vehiculoId,
        tipoServicio: draft.tipoServicio,
        registradoPor: user.id,
        lavadores,
        items,
      });
      setChequeoId(id);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleProductosSubmit(usos: { productoId: string; cantidad: number }[]) {
    if (!chequeoId) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      for (const uso of usos) {
        await registrarUsoProducto(supabase, chequeoId, uso.productoId, uso.cantidad);
      }
      clearDraft();
      // No hay página de detalle de chequeo en v1; los reportes son el lugar
      // donde el trabajo recién registrado queda reflejado.
      router.push("/reportes");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting: submittingChecklist, run: submitChecklistOnce } =
    useSubmitOnce(handleChecklistSubmit);
  const { submitting: submittingProductos, run: submitProductosOnce } =
    useSubmitOnce(handleProductosSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Nuevo chequeo de lavado</h1>
      <VehiculoPicker value={vehiculoId} onChange={setVehiculoId} />
      <div>
        <label htmlFor="tipoServicio">Tipo de servicio</label>
        <input
          id="tipoServicio"
          value={draft.tipoServicio}
          onChange={(e) => setDraft({ tipoServicio: e.target.value })}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <LavadoresPicker value={lavadores} onChange={setLavadores} />
      {error && <p className="text-red-600">{error}</p>}
      {vehiculoId && draft.tipoServicio && lavadores.length > 0 && !chequeoId && (
        <ChecklistForm puntos={puntos} onSubmit={submitChecklistOnce} disabled={submittingChecklist} />
      )}
      {chequeoId && (
        <ProductoUsoForm
          productos={productos}
          onSubmit={submitProductosOnce}
          disabled={submittingProductos}
        />
      )}
    </main>
  );
}
