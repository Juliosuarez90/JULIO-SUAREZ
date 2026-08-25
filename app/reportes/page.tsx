import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
  totalesProductosUsados,
  rankingExcelenciaPorLavador,
  historialChequeos,
  movimientosProducto,
} from "@/lib/domain/reportes";
import { calcularRangoPeriodo } from "@/lib/domain/periodo";
import { RankingLavadores } from "@/components/RankingLavadores";
import { ExportButtons } from "@/components/ExportButtons";
import { PeriodoSelector } from "@/components/PeriodoSelector";
import { BackLink } from "@/components/BackLink";
import { ExportMovimientosButton } from "@/components/ExportMovimientosButton";

// Default reporting window for the fixed-window sections below. Their
// .in() fan-out is a hard PostgREST URL-length ceiling (not merely a slow
// query) once the tables grow past a few thousand rows. A real date-filter
// UI for these sections is future work — "Historial de vehículos" and
// "Totales de productos usados" already have one, via PeriodoSelector.
const DIAS_VENTANA_REPORTE = 90;

export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const { periodo } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const hasta = new Date();
  const desde = new Date(hasta.getTime() - DIAS_VENTANA_REPORTE * 24 * 60 * 60 * 1000);
  const desdeISO = desde.toISOString();
  const hastaISO = hasta.toISOString();

  const { desde: desdePeriodoISO, hasta: hastaPeriodoISO } = calcularRangoPeriodo(periodo ?? "mes");

  let historial: Awaited<ReturnType<typeof historialFallas>>;
  let ranking: Awaited<ReturnType<typeof rankingFallasPorLavador>>;
  let porPunto: Awaited<ReturnType<typeof fallasPorPuntoChecklist>>;
  let stockBajo: Awaited<ReturnType<typeof productosBajoStockMinimo>>;
  let totalesProductos: Awaited<ReturnType<typeof totalesProductosUsados>>;
  let rankingExcelencia: Awaited<ReturnType<typeof rankingExcelenciaPorLavador>>;
  let historialVehiculos: Awaited<ReturnType<typeof historialChequeos>>;
  let movimientos: Awaited<ReturnType<typeof movimientosProducto>>;
  let lavadoresData: { id: string; nombre: string }[];

  // Server Component: an unhandled throw from any of these queries would
  // 500 the whole page. There is no error.tsx boundary in this app, so degrade
  // inline instead.
  try {
    [historial, ranking, porPunto, stockBajo, totalesProductos, rankingExcelencia, historialVehiculos, movimientos] =
      await Promise.all([
        historialFallas(supabase, { desde: desdeISO, hasta: hastaISO }),
        rankingFallasPorLavador(supabase, desdeISO, hastaISO),
        fallasPorPuntoChecklist(supabase),
        productosBajoStockMinimo(supabase),
        totalesProductosUsados(supabase, desdePeriodoISO, hastaPeriodoISO),
        rankingExcelenciaPorLavador(supabase, desdeISO, hastaISO),
        historialChequeos(supabase, desdePeriodoISO, hastaPeriodoISO),
        movimientosProducto(supabase, desdePeriodoISO, hastaPeriodoISO),
      ]);

    const { data, error: lavadoresError } = await supabase
      .from("lavadores")
      .select("id, nombre");
    if (lavadoresError) throw new Error(lavadoresError.message);
    lavadoresData = data ?? [];
  } catch {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <BackLink />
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
    total: r.total,
  }));
  const rankingExcelenciaConNombre = rankingExcelencia.map((r) => ({
    id: r.lavadorId,
    nombre: nombrePorLavadorId.get(r.lavadorId) ?? r.lavadorId,
    total: r.total,
  }));

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Reportes</h1>

      <PeriodoSelector />

      <section>
        <h2 className="mb-2 text-lg font-medium">Historial de vehículos</h2>
        {historialVehiculos.length === 0 ? (
          <p className="text-sm text-gray-600">Sin chequeos registrados en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="pr-4">Fecha</th>
                  <th className="pr-4">Vehículo</th>
                  <th className="pr-4">Tipo de servicio</th>
                  <th className="pr-4">Encargado</th>
                  <th className="pr-4">Lavadores</th>
                  <th className="pr-4">Productos usados</th>
                  <th>Fallas</th>
                </tr>
              </thead>
              <tbody>
                {historialVehiculos.map((h) => (
                  <tr key={h.id} className="border-t">
                    <td className="pr-4 py-1">
                      {new Date(h.fecha).toLocaleString("es-VE", { timeZone: "America/Caracas" })}
                    </td>
                    <td className="pr-4 py-1">
                      {h.vehiculo.placa} — {h.vehiculo.marcaModelo}
                    </td>
                    <td className="pr-4 py-1">{h.tipoServicio}</td>
                    <td className="pr-4 py-1">{h.encargadoNombre}</td>
                    <td className="pr-4 py-1">{h.lavadoresNombres.join(", ")}</td>
                    <td className="pr-4 py-1">
                      {h.productos.length === 0
                        ? "—"
                        : h.productos
                            .map(
                              (p) =>
                                `${p.nombre} (${p.cantidad} ${p.unidadMedida}) — ${p.registradoPorNombre}`
                            )
                            .join(", ")}
                    </td>
                    <td className="py-1">
                      <Link href={`/chequeos/${h.id}`} className="text-brand underline">
                        Ver / agregar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-sm text-gray-600">
        La mayoría de las secciones de abajo muestran los últimos {DIAS_VENTANA_REPORTE}{" "}
        días; &ldquo;Totales de productos usados&rdquo; y &ldquo;Movimientos de
        productos&rdquo; usan el periodo elegido arriba.
      </p>

      <section>
        <h2 className="mb-2 text-lg font-medium">Ranking de fallas por lavador</h2>
        <RankingLavadores ranking={rankingConNombre} />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Mejor lavador (más Excelente)</h2>
        <RankingLavadores ranking={rankingExcelenciaConNombre} columnaTotal="Excelentes" />
      </section>

      <Link href="/reportes/lavadores" className="block text-sm text-brand underline">
        Ver detalle por lavador →
      </Link>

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
              {new Date(f.fecha).toLocaleDateString("es-VE", { timeZone: "America/Caracas" })} —{" "}
              {f.descripcion} ({f.estado})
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

      <section>
        <h2 className="mb-2 text-lg font-medium">Movimientos de productos</h2>
        <ExportMovimientosButton movimientos={movimientos} />
        {movimientos.length === 0 ? (
          <p className="text-sm text-gray-600">Sin movimientos en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="pr-4">Fecha</th>
                  <th className="pr-4">Producto</th>
                  <th className="pr-4">Tipo</th>
                  <th className="pr-4">Cantidad</th>
                  <th>Unidad</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.map((m, i) => (
                  <tr key={i} className="border-t">
                    <td className="pr-4 py-1">
                      {new Date(m.fecha).toLocaleString("es-VE", { timeZone: "America/Caracas" })}
                    </td>
                    <td className="pr-4 py-1">{m.productoNombre}</td>
                    <td className="pr-4 py-1">{m.tipo === "entrada" ? "Entrada" : "Salida"}</td>
                    <td className="pr-4 py-1">{m.cantidad}</td>
                    <td className="py-1">{m.unidadMedida}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
