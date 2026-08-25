"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { actualizarFalla } from "@/lib/domain/fallas";
import { uploadFallaFoto } from "@/lib/storage/uploadFallaFoto";
import { listarFotosDeFalla, borrarFallaFoto } from "@/lib/storage/fallaFotos";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import type { FallaDeChequeo } from "@/lib/domain/fallas";
import type { FallaFoto } from "@/lib/storage/fallaFotos";

interface FallaEditorProps {
  falla: FallaDeChequeo;
  /** Called after the description changes, so the parent can refresh its list. */
  onActualizada: () => void;
}

export function FallaEditor({ falla, onActualizada }: FallaEditorProps) {
  const [descripcion, setDescripcion] = useState(falla.descripcion);
  const [editando, setEditando] = useState(false);
  const [fotos, setFotos] = useState<FallaFoto[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Bumping this re-runs the effect below; the fetch itself stays inside the
  // effect so nothing calls setState synchronously from the effect body.
  const [version, setVersion] = useState(0);
  const recargarFotos = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelado = false;

    async function cargarFotos() {
      try {
        const supabase = createBrowserSupabaseClient();
        const lista = await listarFotosDeFalla(supabase, falla.id);
        if (!cancelado) setFotos(lista);
      } catch {
        if (!cancelado) setError("No se pudieron cargar las fotos");
      }
    }

    cargarFotos();
    return () => {
      cancelado = true;
    };
  }, [falla.id, version]);

  async function guardarDescripcion() {
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await actualizarFalla(supabase, falla.id, descripcion);
      setEditando(false);
      onActualizada();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function agregarFotos(archivos: FileList) {
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      for (const archivo of Array.from(archivos)) {
        await uploadFallaFoto(supabase, falla.id, archivo);
      }
      recargarFotos();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function quitarFoto(foto: FallaFoto) {
    setError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      await borrarFallaFoto(supabase, foto.id, foto.ruta);
      recargarFotos();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const { submitting: guardando, run: guardarOnce } = useSubmitOnce(guardarDescripcion);
  const { submitting: subiendo, run: agregarFotosOnce } = useSubmitOnce(agregarFotos);
  const { submitting: borrando, run: quitarFotoOnce } = useSubmitOnce(quitarFoto);

  const inputFotosId = `fotos-${falla.id}`;

  return (
    <li className="space-y-2 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {editando ? (
            <textarea
              aria-label="Descripción de la falla"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className="w-full rounded border p-2"
            />
          ) : (
            <p className="break-words">{falla.descripcion}</p>
          )}
          <p className="mt-1 text-xs text-gray-600">
            {new Date(falla.fecha).toLocaleString("es-VE", { timeZone: "America/Caracas" })}
            {" · "}
            {falla.estado}
            {falla.puntoChecklist ? ` · ${falla.puntoChecklist}` : " · agregada después"}
          </p>
        </div>
        {editando ? (
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={guardarOnce}
              disabled={guardando}
              className="rounded bg-brand px-3 py-1 text-sm font-medium text-black disabled:opacity-50"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => {
                setDescripcion(falla.descripcion);
                setEditando(false);
              }}
              className="rounded border px-3 py-1 text-sm"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditando(true)}
            className="shrink-0 text-sm text-brand underline"
          >
            Editar
          </button>
        )}
      </div>

      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {fotos.map((foto) => (
            <li key={foto.id} className="space-y-1">
              {foto.url ? (
                // Signed Supabase Storage URLs expire, so they can't go
                // through next/image's remote-pattern allowlist.
                <img
                  src={foto.url}
                  alt="Foto de la falla"
                  className="h-24 w-24 rounded border object-cover"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded border text-xs text-gray-600">
                  No disponible
                </div>
              )}
              <button
                type="button"
                onClick={() => quitarFotoOnce(foto)}
                disabled={borrando}
                className="block w-full text-xs text-red-600 underline disabled:opacity-50"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      <div>
        <label htmlFor={inputFotosId} className="text-sm text-brand underline">
          Agregar fotos
        </label>
        <input
          id={inputFotosId}
          type="file"
          accept="image/*"
          multiple
          disabled={subiendo}
          onChange={(e) => {
            const archivos = e.target.files;
            if (archivos && archivos.length > 0) agregarFotosOnce(archivos);
            // Reset so picking the same file twice in a row still fires onChange.
            e.target.value = "";
          }}
          className="mt-1 w-full text-sm"
        />
      </div>

      {error && <p className="text-red-600">{error}</p>}
    </li>
  );
}
