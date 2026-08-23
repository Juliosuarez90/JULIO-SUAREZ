"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Encargado } from "@/lib/domain/types";

export default function EncargadosPage() {
  return (
    <CatalogoManager<Encargado>
      tabla="encargados"
      titulo="Encargados"
      ordenarPor="nombre"
      campos={[{ nombre: "nombre", etiqueta: "Nombre" }]}
      renderFila={(e) => e.nombre}
    />
  );
}
