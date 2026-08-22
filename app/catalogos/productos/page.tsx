"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Producto } from "@/lib/domain/types";

export default function ProductosPage() {
  return (
    <CatalogoManager<Producto>
      tabla="productos"
      titulo="Productos"
      ordenarPor="nombre"
      campos={[
        { nombre: "nombre", etiqueta: "Nombre" },
        { nombre: "unidad_medida", etiqueta: "Unidad de medida" },
        { nombre: "stock_actual", etiqueta: "Stock actual", tipo: "number" },
        { nombre: "stock_minimo", etiqueta: "Stock mínimo", tipo: "number" },
      ]}
      renderFila={(p) => `${p.nombre} — stock: ${p.stockActual} ${p.unidadMedida}`}
    />
  );
}
