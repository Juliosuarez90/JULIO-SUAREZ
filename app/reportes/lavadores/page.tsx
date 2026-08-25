import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { historialLavador } from "@/lib/domain/reportes";
import { listarActivos } from "@/lib/domain/catalogos";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";
import { LavadorHistorialFiltros } from "@/components/LavadorHistorialFiltros";
import { BackLink } from "@/components/BackLink";
import type { Lavador } from "@/lib/domain/types";

export default async function HistorialLavadorPage({
  searchParams,
}: {
  searchParams: Promise<{ lavadorId?: string; periodo?: string }>;
}) {
  const { lavadorId, periodo } = await searchParams;
  const supabase = await createServerSupabaseClient();

  // Server Component: an unhandled throw would 500 the whole page and this
  // app has no error.tsx boundary, so degrade inline — same shape as
  // app/reportes/page.tsx.
  let lavadores: Lavador[];
  try {
    lavadores = await listarActivos<Lavador>(supabase.from.bind(supabase), "lavadores", "nombre");
  } catch {
    return (
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <BackLink />
        <h1 className="text-xl font-semibold">Historial por lavador</h1>
        <p className="text-red-600">
          No se pudieron cargar los lavadores. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  const { desde, hasta } = calcularRangoPeriodo(periodo ?? "mes");

  let historial: Awaited<ReturnType<typeof historialLavador>> | null = null;
  if (lavadorId) {
    try {
      historial = await historialLavador(supabase, lavadorId, desde, hasta);
    } catch {
      return (
        <main className="mx-auto max-w-3xl space-y-4 p-4">
          <BackLink />
          <h1 className="text-xl font-semibold">Historial por lavador</h1>
          <p className="text-red-600">No se pudo cargar el historial de este lavador.</p>
        </main>
      );
    }
  }

  const lavadorSeleccionado = lavadores.find((l) => l.id === lavadorId);

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Historial por lavador</h1>

      <LavadorHistorialFiltros lavadores={lavadores} />

      {!historial ? (
        <p className="text-sm text-gray-600">Selecciona un lavador para ver su historial.</p>
      ) : (
        <>
          <p className="text-sm text-gray-600">
            {lavadorSeleccionado?.nombre ?? "Lavador"}: {historial.totalChequeos} vehículo(s)
            lavado(s) y {historial.fallas.length} falla(s) en este periodo.
          </p>

          <section>
            <h2 className="mb-2 text-lg font-medium">Vehículos lavados</h2>
            {historial.chequeos.length === 0 ? (
              <p className="text-sm text-gray-600">Sin chequeos en este periodo.</p>
            ) : (
              <ul className="divide-y">
                {historial.chequeos.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      {new Date(c.fecha).toLocaleString("es-VE", {
                        timeZone: "America/Caracas",
                      })}{" "}
                      — {c.vehiculoPlaca} — {c.tipoServicio}
                    </span>
                    <Link
                      href={`/chequeos/${c.id}`}
                      className="shrink-0 text-sm text-brand underline"
                    >
                      Ver / agregar
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-lg font-medium">Fallas reportadas</h2>
            {historial.fallas.length === 0 ? (
              <p className="text-sm text-gray-600">Sin fallas en este periodo.</p>
            ) : (
              <ul className="divide-y">
                {historial.fallas.map((f) => (
                  <li key={f.id} className="py-2">
                    {new Date(f.fecha).toLocaleDateString("es-VE", {
                      timeZone: "America/Caracas",
                    })}{" "}
                    — {f.descripcion} ({f.estado})
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
