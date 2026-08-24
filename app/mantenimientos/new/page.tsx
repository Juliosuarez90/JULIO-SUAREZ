"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { registrarMantenimiento } from "@/lib/domain/mantenimientos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { BackLink } from "@/components/BackLink";
import type { Equipo } from "@/lib/domain/types";

interface FallaAbierta {
  id: string;
  descripcion: string;
}

export default function NuevoMantenimientoPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [fallasAbiertas, setFallasAbiertas] = useState<FallaAbierta[]>([]);
  const [equipoId, setEquipoId] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [fallaId, setFallaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Equipo>(supabase.from.bind(supabase), "equipos", "nombre")
      .then(setEquipos)
      .catch(() => setError("No se pudieron cargar los equipos"));
  }, []);

  useEffect(() => {
    if (!equipoId) return;
    const supabase = createBrowserSupabaseClient();
    supabase
      .from("fallas")
      .select("id, descripcion")
      .eq("equipo_id", equipoId)
      .eq("estado", "abierta")
      .then(
        ({ data, error }) => {
          if (error) {
            setError("No se pudieron cargar las fallas abiertas del equipo");
            return;
          }
          setFallasAbiertas((data as FallaAbierta[]) ?? []);
        },
        () => setError("No se pudieron cargar las fallas abiertas del equipo")
      );
  }, [equipoId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await registrarMantenimiento(supabase, {
        equipoId,
        descripcion,
        realizadoPor: user.id,
        fallaId,
      });
      router.push("/mantenimientos");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Registrar mantenimiento</h1>
      <form onSubmit={handleSubmit} className="space-y-2">
        <div>
          <label htmlFor="equipo">Equipo</label>
          <select
            id="equipo"
            value={equipoId}
            onChange={(e) => {
              setEquipoId(e.target.value);
              setFallaId(null);
            }}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="">Seleccione un equipo</option>
            {equipos.map((eq) => (
              <option key={eq.id} value={eq.id}>
                {eq.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="descripcion">Qué se hizo</label>
          <textarea
            id="descripcion"
            required
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        {equipoId && fallasAbiertas.length > 0 && (
          <div>
            <label htmlFor="falla">Falla relacionada (opcional)</label>
            <select
              id="falla"
              value={fallaId ?? ""}
              onChange={(e) => setFallaId(e.target.value || null)}
              className="mt-1 w-full rounded border p-2"
            >
              <option value="">Ninguna</option>
              {fallasAbiertas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.descripcion}
                </option>
              ))}
            </select>
          </div>
        )}
        {error && <p className="text-red-600">{error}</p>}
        <button type="submit" className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark">
          Guardar mantenimiento
        </button>
      </form>
    </main>
  );
}
