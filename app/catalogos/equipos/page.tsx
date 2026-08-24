"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Equipo } from "@/lib/domain/types";

export default function EquiposPage() {
  return (
    <CatalogoManager<Equipo>
      tabla="equipos"
      titulo="Equipos de trabajo"
      ordenarPor="nombre"
      campos={[
        { nombre: "nombre", etiqueta: "Nombre" },
        { nombre: "descripcion", etiqueta: "Descripción" },
      ]}
      renderFila={(e) => e.nombre}
    />
  );
}
