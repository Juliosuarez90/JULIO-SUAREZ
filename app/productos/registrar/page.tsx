import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listarChequeosRecientes } from "@/lib/domain/registroProductos";
import { BackLink } from "@/components/BackLink";

export default async function RegistrarProductosPage() {
  const supabase = await createServerSupabaseClient();

  let chequeos: Awaited<ReturnType<typeof listarChequeosRecientes>>;
  try {
    chequeos = await listarChequeosRecientes(supabase);
  } catch {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <BackLink />
      <h1 className="text-xl font-semibold">Registrar productos</h1>
        <p className="text-red-600">
          No se pudieron cargar los chequeos recientes. Intenta de nuevo más tarde.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Registrar productos</h1>
      <p className="text-sm text-gray-600">Chequeos de las últimas 12 horas.</p>
      {chequeos.length === 0 ? (
        <p>No hay chequeos recientes.</p>
      ) : (
        <ul className="divide-y">
          {chequeos.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <Link href={`/productos/registrar/${c.id}`} className="text-brand underline">
                {c.placa} — {c.tipoServicio} —{" "}
                {new Date(c.fechaHora).toLocaleTimeString("es-VE", {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "America/Caracas",
                })}
              </Link>
              <span>{c.tieneProductos ? "✅" : "pendiente"}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
