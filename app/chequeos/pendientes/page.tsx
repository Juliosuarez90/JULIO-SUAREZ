import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listarChequeosPendientes } from "@/lib/domain/registroProductos";
import { BackLink } from "@/components/BackLink";

export default async function ChequeosPendientesPage() {
  const supabase = await createServerSupabaseClient();

  let chequeos: Awaited<ReturnType<typeof listarChequeosPendientes>>;
  try {
    chequeos = await listarChequeosPendientes(supabase);
  } catch {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <BackLink />
        <h1 className="text-xl font-semibold">Chequeos pendientes</h1>
        <p className="text-red-600">
          No se pudieron cargar los chequeos pendientes. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Chequeos pendientes</h1>
      <p className="text-sm text-gray-600">Chequeos iniciados a los que aún les falta el checklist.</p>
      {chequeos.length === 0 ? (
        <p>No hay chequeos pendientes.</p>
      ) : (
        <ul className="divide-y">
          {chequeos.map((c) => (
            <li key={c.id} className="py-2">
              <Link href={`/chequeos/pendientes/${c.id}`} className="text-brand underline">
                {c.placa} — {c.tipoServicio} — {c.encargadoNombre} —{" "}
                {new Date(c.fechaHora).toLocaleString("es-VE", { timeZone: "America/Caracas" })}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
