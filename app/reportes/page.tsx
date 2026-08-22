import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  historialFallas,
  rankingFallasPorLavador,
  fallasPorPuntoChecklist,
  productosBajoStockMinimo,
} from "@/lib/domain/reportes";
import { RankingLavadores } from "@/components/RankingLavadores";
import { ExportButtons } from "@/components/ExportButtons";

export default async function ReportesPage() {
  const supabase = await createServerSupabaseClient();

  const [historial, ranking, porPunto, stockBajo] = await Promise.all([
    historialFallas(supabase, {}),
    rankingFallasPorLavador(supabase, null, null),
    fallasPorPuntoChecklist(supabase),
    productosBajoStockMinimo(supabase),
  ]);

  const { data: usuarios } = await supabase.from("usuarios_publicos").select("id, email");
  const emailPorId = new Map((usuarios ?? []).map((u: any) => [u.id, u.email]));
  const rankingConEmail = ranking.map((r) => ({
    ...r,
    email: emailPorId.get(r.usuarioId) ?? r.usuarioId,
  }));

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4">
      <h1 className="text-xl font-semibold">Reportes</h1>

      <section>
        <h2 className="mb-2 text-lg font-medium">Ranking de fallas por lavador</h2>
        <RankingLavadores ranking={rankingConEmail} />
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
