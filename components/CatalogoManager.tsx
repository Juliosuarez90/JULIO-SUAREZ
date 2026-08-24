"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem, desactivarItem } from "@/lib/domain/catalogos";
import { BackLink } from "@/components/BackLink";

interface CampoTexto {
  nombre: string;
  etiqueta: string;
  tipo?: "text" | "number";
}

interface CatalogoManagerProps<T extends { id: string }> {
  tabla: string;
  titulo: string;
  campos: CampoTexto[];
  ordenarPor?: string;
  renderFila: (item: T) => string;
}

export function CatalogoManager<T extends { id: string }>({
  tabla,
  titulo,
  campos,
  ordenarPor,
  renderFila,
}: CatalogoManagerProps<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const supabase = createBrowserSupabaseClient();

  async function cargar() {
    try {
      const data = await listarActivos<T>(supabase.from.bind(supabase), tabla, ordenarPor);
      setItems(data);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    // Fetch-on-mount from Supabase (an external system), the case the React
    // docs call out as a legitimate use of setState inside an effect:
    // https://react.dev/learn/you-might-not-need-an-effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const valores: Record<string, unknown> = { activo: true };
      for (const campo of campos) {
        valores[campo.nombre] =
          campo.tipo === "number" ? Number(form[campo.nombre] ?? 0) : form[campo.nombre] ?? "";
      }
      await crearItem(supabase.from.bind(supabase), tabla, valores);
      setForm({});
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDesactivar(id: string) {
    setError(null);
    try {
      await desactivarItem(supabase.from.bind(supabase), tabla, id);
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="mb-4 text-lg font-semibold">{titulo}</h1>
      {/* Shared by the three operations (cargar / agregar / desactivar), so it
          lives outside the form rather than inside it. */}
      {error && <p className="mb-2 text-red-600">{error}</p>}
      <form onSubmit={handleSubmit} className="mb-6 space-y-2">
        {campos.map((campo) => (
          <div key={campo.nombre}>
            <label htmlFor={campo.nombre}>{campo.etiqueta}</label>
            <input
              id={campo.nombre}
              type={campo.tipo === "number" ? "number" : "text"}
              value={form[campo.nombre] ?? ""}
              onChange={(e) => setForm({ ...form, [campo.nombre]: e.target.value })}
              className="mt-1 w-full rounded border p-2"
            />
          </div>
        ))}
        <button type="submit" className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark">
          Agregar
        </button>
      </form>
      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between py-2">
            <span>{renderFila(item)}</span>
            <button onClick={() => handleDesactivar(item.id)} className="text-sm text-red-600">
              Desactivar
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
