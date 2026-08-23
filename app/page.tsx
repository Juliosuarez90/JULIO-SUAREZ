import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const OPERACION = [
  { href: "/chequeos/new", titulo: "Nuevo chequeo de lavado" },
  { href: "/fallas/new", titulo: "Reportar falla" },
  { href: "/productos/registrar", titulo: "Registrar productos" },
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
    <main className="mx-auto max-w-2xl space-y-8 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Control de Lavado</h1>
        <LogoutButton />
      </div>

      <section>
        <h2 className="mb-2 text-lg font-medium">Operación</h2>
        <ul className="divide-y">
          {OPERACION.map((item) => (
            <li key={item.href} className="py-2">
              <Link href={item.href} className="text-blue-600 underline">
                {item.titulo}
              </Link>
            </li>
          ))}
          {esMaster && (
            <li className="py-2">
              <Link href="/usuarios/nuevo" className="text-blue-600 underline">
                Crear usuario
              </Link>
            </li>
          )}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-medium">Catálogos</h2>
        <ul className="divide-y">
          {CATALOGOS.map((item) => (
            <li key={item.href} className="py-2">
              <Link href={item.href} className="text-blue-600 underline">
                {item.titulo}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
