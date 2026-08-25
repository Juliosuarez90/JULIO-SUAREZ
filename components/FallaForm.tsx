"use client";

import { useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { crearFalla } from "@/lib/domain/fallas";
import { uploadFallaFoto } from "@/lib/storage/uploadFallaFoto";
import { listarActivos } from "@/lib/domain/catalogos";
import { useCurrentUser } from "@/lib/auth/useCurrentUser";
import { useEffect } from "react";
import type { Equipo, Producto } from "@/lib/domain/types";

interface FallaFormProps {
  vehiculoId: string | null;
  chequeoItemId: string | null;
  /** Service this falla belongs to, so it counts for that chequeo's lavadores. */
  chequeoId?: string | null;
  onCreated: (fallaId: string) => void;
}

export function FallaForm({
  vehiculoId,
  chequeoItemId,
  chequeoId = null,
  onCreated,
}: FallaFormProps) {
  const { user } = useCurrentUser();
  const [descripcion, setDescripcion] = useState("");
  const [equipoId, setEquipoId] = useState<string | null>(null);
  const [productoId, setProductoId] = useState<string | null>(null);
  const [fotos, setFotos] = useState<FileList | null>(null);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Equipo>(supabase.from.bind(supabase), "equipos", "nombre")
      .then(setEquipos)
      .catch(() => setError("No se pudieron cargar los equipos"));
    listarActivos<Producto>(supabase.from.bind(supabase), "productos", "nombre")
      .then(setProductos)
      .catch(() => setError("No se pudieron cargar los productos"));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!user) {
      setError("No se pudo identificar tu sesión, vuelve a iniciar sesión");
      return;
    }
    try {
      const supabase = createBrowserSupabaseClient();
      const fallaId = await crearFalla(
        supabase,
        { descripcion, chequeoItemId, chequeoId, vehiculoId, equipoId, productoId },
        user.id
      );
      if (fotos) {
        for (const file of Array.from(fotos)) {
          await uploadFallaFoto(supabase, fallaId, file);
        }
      }
      onCreated(fallaId);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded border border-red-300 p-3">
      <div>
        <label htmlFor="descripcion">Descripción de la falla</label>
        <textarea
          id="descripcion"
          required
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <div>
        <label htmlFor="equipo">Equipo causante (opcional)</label>
        <select
          id="equipo"
          value={equipoId ?? ""}
          onChange={(e) => setEquipoId(e.target.value || null)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Ninguno</option>
          {equipos.map((eq) => (
            <option key={eq.id} value={eq.id}>
              {eq.nombre}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="producto">Producto causante (opcional)</label>
        <select
          id="producto"
          value={productoId ?? ""}
          onChange={(e) => setProductoId(e.target.value || null)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Ninguno</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="fotos">Fotos</label>
        <input
          id="fotos"
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => setFotos(e.target.files)}
          className="mt-1 w-full"
        />
      </div>
      {error && <p className="text-red-600">{error}</p>}
      <button type="submit" className="rounded bg-red-600 px-4 py-2 text-white">
        Guardar falla
      </button>
    </form>
  );
}
