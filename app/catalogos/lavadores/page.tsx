"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Lavador } from "@/lib/domain/types";

export default function LavadoresPage() {
  return (
    <CatalogoManager<Lavador>
      tabla="lavadores"
      titulo="Lavadores"
      ordenarPor="nombre"
      campos={[{ nombre: "nombre", etiqueta: "Nombre" }]}
      renderFila={(l) => l.nombre}
    />
  );
}
