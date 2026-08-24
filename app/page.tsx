import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";
import { Logo } from "@/components/Logo";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/chequeos/pendientes", titulo: "Chequeos pendientes" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
  { href: "/productos/entradas", titulo: "Registrar entrada de producto" },
  { href: "/reportes", titulo: "Reportes" },
  { href: "/mantenimientos", titulo: "Historial de mantenimientos" },
  { href: "/mantenimientos/new", titulo: "Registrar mantenimiento" },
];

const CATALOGOS = [
  { href: "/catalogos/vehiculos", titulo: "Vehículos" },
  { href: "/catalogos/productos", titulo: "Productos" },
  { href: "/catalogos/equipos", titulo: "Equipos" },
  { href: "/catalogos/checklist", titulo: "Puntos del checklist" },
  { href: "/catalogos/tipos-servicio", titulo: "Tipos de servicio" },
  { href: "/catalogos/lavadores", titulo: "Lavadores" },
  { href: "/catalogos/encargados", titulo: "Encargados" },
];

function ModuloCard({ href, titulo }: { href: string; titulo: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-2 rounded-lg border border-white/25 border-l-4 border-l-brand bg-white/[0.07] p-4 shadow-sm transition hover:bg-white/[0.12] active:bg-white/[0.16]"
    >
      <span className="font-medium">{titulo}</span>
      <span className="text-brand" aria-hidden="true">
        ›
      </span>
    </Link>
  );
}

export default async function Home() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let esMaster = false;
  if (user) {
    const { data: perfil } = await supabase
      .from("perfiles")
      .select("es_master")
      .eq("id", user.id)
      .single();
    esMaster = perfil?.es_master ?? false;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-10 p-4">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <Logo className="h-12 w-auto" />
          <h1 className="text-xl font-semibold">Óptimo</h1>
        </div>
        <LogoutButton />
      </div>

      <section>
        <h2 className="mb-3 text-lg font-medium">Operación</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {OPERACION.map((item) => (
            <ModuloCard key={item.href} href={item.href} titulo={item.titulo} />
          ))}
          {esMaster && <ModuloCard href="/usuarios/nuevo" titulo="Crear usuario" />}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-medium">Catálogos</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CATALOGOS.map((item) => (
            <ModuloCard key={item.href} href={item.href} titulo={item.titulo} />
          ))}
        </div>
      </section>
    </main>
  );
}
