"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos, crearItem, desactivarItem } from "@/lib/domain/catalogos";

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

// Postgres columns are snake_case (marca_modelo, unidad_medida, stock_actual, ...)
// while the domain types (Vehiculo, Producto, Equipo, PuntoChecklist) are
// camelCase. listarActivos() returns raw rows as Supabase sends them, so this
// component maps keys to camelCase once here, letting every renderFila
// callback (and the domain types themselves) stay camelCase throughout.
function snakeToCamel(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
}

function mapRowToCamelCase<T>(row: Record<string, unknown>): T {
  const mapped: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    mapped[snakeToCamel(key)] = row[key];
  }
  return mapped as T;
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
    const data = await listarActivos<Record<string, unknown>>(
      supabase.from.bind(supabase),
      tabla,
      ordenarPor
    );
    setItems(data.map((row) => mapRowToCamelCase<T>(row)));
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
    await desactivarItem(supabase.from.bind(supabase), tabla, id);
    await cargar();
  }

  return (
    <section className="mx-auto max-w-2xl p-4">
      <h1 className="mb-4 text-lg font-semibold">{titulo}</h1>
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
        {error && <p className="text-red-600">{error}</p>}
        <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-white">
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
