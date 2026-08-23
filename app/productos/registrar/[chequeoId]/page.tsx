"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import type { Producto } from "@/lib/domain/types";

export default function RegistrarProductosFormPage() {
  const router = useRouter();
  const { chequeoId } = useParams<{ chequeoId: string }>();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));
  }, []);

  async function handleSubmit(usos: { productoId: string; cantidad: number }[]) {
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      for (const uso of usos) {
        if (uso.cantidad <= 0) continue;
        await registrarUsoProducto(supabase, chequeoId, uso.productoId, uso.cantidad);
      }
      router.push("/productos/registrar");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Registrar productos</h1>
      {error && <p className="text-red-600">{error}</p>}
      <ProductoUsoForm productos={productos} onSubmit={submitOnce} disabled={submitting} />
    </main>
  );
}
