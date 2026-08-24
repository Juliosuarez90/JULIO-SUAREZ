"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarEntradaProducto } from "@/lib/domain/productos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { BackLink } from "@/components/BackLink";
import type { Producto } from "@/lib/domain/types";

export default function RegistrarEntradaProductoPage() {
  const { user } = useCurrentUser();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [productoId, setProductoId] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [notas, setNotas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setExito(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const producto = productos.find((p) => p.id === productoId);
      await registrarEntradaProducto(
        supabase,
        productoId,
        Number(cantidad),
        notas.trim() || undefined,
        user.id
      );
      setExito(
        `Entrada registrada: ${cantidad} ${producto?.unidadMedida ?? ""} de ${producto?.nombre ?? ""}`
      );
      setProductoId("");
      setCantidad("");
      setNotas("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-sm space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Registrar entrada de producto</h1>
      <form onSubmit={submitOnce} className="space-y-4">
        <div>
          <label htmlFor="producto">Producto</label>
          <select
            id="producto"
            required
            value={productoId}
            onChange={(e) => setProductoId(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un producto</option>
            {productos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre} ({p.unidadMedida})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="cantidad">Cantidad</label>
          <input
            id="cantidad"
            type="number"
            required
            min="0.01"
            step="0.01"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="notas">Notas (opcional)</label>
          <textarea
            id="notas"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            className="mt-1 w-full rounded border p-1"
          />
        </div>
        {error && <p className="text-red-600">{error}</p>}
        {exito && <p className="text-green-700">{exito}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-brand p-2 font-medium text-black hover:bg-brand-dark disabled:opacity-50"
        >
          Registrar entrada
        </button>
      </form>
    </main>
  );
}
