"use client";

import { useState } from "react";
import type { Producto } from "@/lib/domain/types";

interface UsoProducto {
  productoId: string;
  cantidad: number;
}

interface ProductoUsoFormProps {
  productos: Producto[];
  onSubmit: (usos: UsoProducto[]) => void;
  disabled?: boolean;
}

export function ProductoUsoForm({ productos, onSubmit, disabled = false }: ProductoUsoFormProps) {
  const [usos, setUsos] = useState<UsoProducto[]>([]);
  const [productoId, setProductoId] = useState("");
  const [cantidad, setCantidad] = useState("");

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!productoId || Number(cantidad) <= 0) return;
    setUsos([...usos, { productoId, cantidad: Number(cantidad) }]);
    setProductoId("");
    setCantidad("");
  }

  function handleFinalizar() {
    onSubmit(usos);
  }

  return (
    <form onSubmit={handleAdd} className="space-y-2 rounded border p-3">
      <div>
        <label htmlFor="producto">Producto</label>
        <select
          id="producto"
          value={productoId}
          onChange={(e) => setProductoId(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        >
          <option value="">Seleccione un producto</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} ({p.unidadMedida})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="cantidad">Cantidad</label>
        <input
          id="cantidad"
          type="number"
          min="0.01"
          step="0.01"
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          className="mt-1 w-full rounded border p-2"
        />
      </div>
      <button type="submit" className="rounded bg-brand px-4 py-2 font-medium text-black hover:bg-brand-dark">
        Agregar producto
      </button>
      <ul>
        {usos.map((u, i) => (
          <li key={i}>
            {productos.find((p) => p.id === u.productoId)?.nombre}: {u.cantidad}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={handleFinalizar}
        disabled={disabled}
        className="rounded bg-green-600 px-4 py-2 text-white"
      >
        Finalizar
      </button>
    </form>
  );
}
