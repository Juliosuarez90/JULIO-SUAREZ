"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarUsoProducto } from "@/lib/domain/productos";
import { listarUsosProductoDeChequeo } from "@/lib/domain/registroProductos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import type { Producto } from "@/lib/domain/types";
import type { UsoProductoRegistrado } from "@/lib/domain/registroProductos";

interface ChequeoResumen {
  placa: string;
  tipoServicio: string;
}

export default function RegistrarProductosFormPage() {
  const router = useRouter();
  const { chequeoId } = useParams<{ chequeoId: string }>();
  const { user } = useCurrentUser();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [chequeo, setChequeo] = useState<ChequeoResumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usosExistentes, setUsosExistentes] = useState<UsoProductoRegistrado[]>([]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));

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

    listarUsosProductoDeChequeo(supabase, chequeoId)
      .then(setUsosExistentes)
      .catch(() => setError("No se pudieron cargar los productos ya registrados"));
  }, [chequeoId]);

  async function handleSubmit(usos: { productoId: string; cantidad: number }[]) {
    if (!user) {
      setError("No se pudo identificar tu sesión, vuelve a iniciar sesión");
      return;
    }
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      for (const uso of usos) {
        if (!uso.productoId) continue;
        if (uso.cantidad <= 0) continue;
        await registrarUsoProducto(supabase, chequeoId, uso.productoId, uso.cantidad, user.id);
      }
      router.push("/productos/registrar");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <Link href="/productos/registrar" className="text-sm text-brand underline">
        Volver
      </Link>
      <h1 className="text-xl font-semibold">Registrar productos</h1>
      <p className="text-sm text-gray-600">
        {chequeo ? `${chequeo.placa} — ${chequeo.tipoServicio}` : "Cargando chequeo..."}
      </p>
      {usosExistentes.length > 0 && (
        <div className="rounded border p-3">
          <p className="mb-2 font-medium">Productos ya registrados</p>
          <ul className="divide-y">
            {usosExistentes.map((u, i) => (
              <li key={i} className="py-1 text-sm">
                {u.productoNombre} — {u.cantidad} {u.unidadMedida} — registrado por{" "}
                {u.registradoPorNombre}
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="text-red-600">{error}</p>}
      <ProductoUsoForm productos={productos} onSubmit={submitOnce} disabled={submitting} />
    </main>
  );
}
