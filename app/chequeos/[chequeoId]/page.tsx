"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { obtenerChequeo } from "@/lib/domain/chequeos";
import { listarUsosProductoDeChequeo } from "@/lib/domain/registroProductos";
import { FallasDeChequeo } from "@/components/FallasDeChequeo";
import type { ChequeoDetalle } from "@/lib/domain/chequeos";
import type { UsoProductoRegistrado } from "@/lib/domain/registroProductos";

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-gray-600">{etiqueta}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

export default function DetalleChequeoPage() {
  const { chequeoId } = useParams<{ chequeoId: string }>();
  const [chequeo, setChequeo] = useState<ChequeoDetalle | null>(null);
  const [usos, setUsos] = useState<UsoProductoRegistrado[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();

    obtenerChequeo(supabase, chequeoId)
      .then(setChequeo)
      .catch(() => setError("No se pudo cargar el chequeo"));

    listarUsosProductoDeChequeo(supabase, chequeoId)
      .then(setUsos)
      .catch(() => setError("No se pudieron cargar los productos del chequeo"));
  }, [chequeoId]);

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4">
      <Link href="/reportes" className="inline-flex items-center gap-1 text-sm text-brand underline">
        <span aria-hidden="true">←</span> Volver a reportes
      </Link>
      <h1 className="text-xl font-semibold">Detalle del chequeo</h1>

      {error && <p className="text-red-600">{error}</p>}

      {!chequeo ? (
        <p className="text-sm text-gray-600">Cargando chequeo...</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded border p-3 text-sm">
            <Dato
              etiqueta="Fecha"
              valor={new Date(chequeo.fechaHora).toLocaleString("es-VE", {
                timeZone: "America/Caracas",
              })}
            />
            <Dato etiqueta="Vehículo" valor={`${chequeo.placa} — ${chequeo.marcaModelo}`} />
            <Dato etiqueta="Tipo de servicio" valor={chequeo.tipoServicio} />
            <Dato etiqueta="Encargado" valor={chequeo.encargadoNombre} />
            <Dato
              etiqueta="Lavadores"
              valor={chequeo.lavadoresNombres.join(", ") || "—"}
            />
            <Dato
              etiqueta="Checklist"
              valor={chequeo.checklistCompletado ? "Completado" : "Pendiente"}
            />
            {chequeo.notasPertenencias && (
              <div className="col-span-2">
                <dt className="text-xs text-gray-600">Pertenencias encontradas</dt>
                <dd className="whitespace-pre-wrap">{chequeo.notasPertenencias}</dd>
              </div>
            )}
          </dl>

          <section className="space-y-2">
            <h2 className="text-lg font-medium">Productos usados</h2>
            {usos.length === 0 ? (
              <p className="text-sm text-gray-600">Sin productos registrados en este chequeo.</p>
            ) : (
              <ul className="divide-y text-sm">
                {usos.map((u, i) => (
                  <li key={i} className="py-1">
                    {u.productoNombre} — {u.cantidad} {u.unidadMedida} — registrado por{" "}
                    {u.registradoPorNombre}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <FallasDeChequeo chequeoId={chequeo.id} vehiculoId={chequeo.vehiculoId} />
        </>
      )}
    </main>
  );
}
