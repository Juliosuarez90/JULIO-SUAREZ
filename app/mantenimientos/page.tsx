import { createServerSupabaseClient } from "@/lib/supabase/server";
import Link from "next/link";
import { BackLink } from "@/components/BackLink";

interface MantenimientoRow {
  id: string;
  fecha: string;
  descripcion: string;
  equipos: { nombre: string } | null;
}

export default async function MantenimientosPage() {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("mantenimientos_equipo")
    .select("id, fecha, descripcion, equipos(nombre)")
    .order("fecha", { ascending: false });
  const mantenimientos = (data ?? []) as unknown as MantenimientoRow[];

  if (error) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <h1 className="text-xl font-semibold">Historial de mantenimientos</h1>
        <p className="text-red-600">
          No se pudo cargar el historial de mantenimientos. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <BackLink />
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Historial de mantenimientos</h1>
        <Link href="/mantenimientos/new" className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark">
          Registrar mantenimiento
        </Link>
      </div>
      <ul className="divide-y">
        {mantenimientos.map((m) => (
          <li key={m.id} className="py-2">
            <strong>{m.equipos?.nombre}</strong> — {new Date(m.fecha).toLocaleDateString("es-VE")}
            <p>{m.descripcion}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
