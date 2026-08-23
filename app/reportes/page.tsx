import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
  totalesProductosUsados,
  rankingExcelenciaPorLavador,
} from "@/lib/domain/reportes";
import { RankingLavadores } from "@/components/RankingLavadores";
import { ExportButtons } from "@/components/ExportButtons";

// Default reporting window. Both the historial and the ranking are otherwise
// unbounded, and the ranking's .in() fan-out over falla ids is a hard
// PostgREST URL-length ceiling (not merely a slow query) once the table grows
// past a few thousand rows. A real date-filter UI is future work.
const DIAS_VENTANA_REPORTE = 90;

export default async function ReportesPage() {
  const supabase = await createServerSupabaseClient();

  const hasta = new Date();
  const desde = new Date(hasta.getTime() - DIAS_VENTANA_REPORTE * 24 * 60 * 60 * 1000);
  const desdeISO = desde.toISOString();
  const hastaISO = hasta.toISOString();

  let historial: Awaited<ReturnType<typeof historialFallas>>;
  let ranking: Awaited<ReturnType<typeof rankingFallasPorLavador>>;
  let porPunto: Awaited<ReturnType<typeof fallasPorPuntoChecklist>>;
  let stockBajo: Awaited<ReturnType<typeof productosBajoStockMinimo>>;
  let totalesProductos: Awaited<ReturnType<typeof totalesProductosUsados>>;
  let rankingExcelencia: Awaited<ReturnType<typeof rankingExcelenciaPorLavador>>;
  let lavadoresData: { id: string; nombre: string }[];

  // Server Component: an unhandled throw from any of these queries would
  // 500 the whole page. There is no error.tsx boundary in this app, so degrade
  // inline instead.
  try {
    [historial, ranking, porPunto, stockBajo, totalesProductos, rankingExcelencia] = await Promise.all([
      historialFallas(supabase, { desde: desdeISO, hasta: hastaISO }),
      rankingFallasPorLavador(supabase, desdeISO, hastaISO),
      fallasPorPuntoChecklist(supabase),
      productosBajoStockMinimo(supabase),
      totalesProductosUsados(supabase, desdeISO, hastaISO),
      rankingExcelenciaPorLavador(supabase, desdeISO, hastaISO),
    ]);

    const { data, error: lavadoresError } = await supabase
      .from("lavadores")
      .select("id, nombre");
    if (lavadoresError) throw new Error(lavadoresError.message);
    lavadoresData = data ?? [];
  } catch {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <h1 className="text-xl font-semibold">Reportes</h1>
        <p className="text-red-600">
          No se pudieron cargar los reportes. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  const nombrePorLavadorId = new Map(lavadoresData.map((l) => [l.id, l.nombre as string]));
  const rankingConNombre = ranking.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.totalFallas,
  }));
  const rankingExcelenciaConNombre = rankingExcelencia.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.totalFallas,
  }));

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4">
      <h1 className="text-xl font-semibold">Reportes</h1>
      <p className="text-sm text-gray-600">
        Mostrando los últimos {DIAS_VENTANA_REPORTE} días.
      </p>

      <section>
        <h2 className="mb-2 text-lg font-medium">Ranking de fallas por lavador</h2>
        <RankingLavadores ranking={rankingConNombre} />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Mejor lavador (más Excelente)</h2>
        <RankingLavadores ranking={rankingExcelenciaConNombre} columnaTotal="Excelentes" />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Fallas más frecuentes por punto</h2>
        <ul>
          {porPunto.map((p) => (
            <li key={p.punto}>
              {p.punto}: {p.total}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Historial de fallas</h2>
        <ExportButtons fallas={historial} />
        <ul className="divide-y">
          {historial.map((f) => (
            <li key={f.id} className="py-2">
              {new Date(f.fecha).toLocaleDateString("es-VE")} — {f.descripcion} ({f.estado})
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Totales de productos usados</h2>
        {totalesProductos.length === 0 ? (
          <p className="text-sm text-gray-600">Sin uso de productos registrado en este periodo.</p>
        ) : (
          <ul className="divide-y">
            {totalesProductos.map((t) => (
              <li key={t.productoId} className="py-2">
                {t.nombre}: {t.total} {t.unidadMedida}
              </li>
            ))}
          </ul>
        )}
      </section>

      {stockBajo.length > 0 && (
        <section className="rounded border border-yellow-400 bg-yellow-50 p-3">
          <h2 className="mb-2 text-lg font-medium">Productos bajo stock mínimo</h2>
          <ul>
            {stockBajo.map((p) => (
              <li key={p.id}>
                {p.nombre}: {p.stockActual} {p.unidadMedida} (mínimo {p.stockMinimo})
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
