"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { TipoServicio } from "@/lib/domain/types";

export default function TiposServicioPage() {
  return (
    <CatalogoManager<TipoServicio>
      tabla="tipos_servicio"
      titulo="Tipos de servicio"
      ordenarPor="nombre"
      campos={[{ nombre: "nombre", etiqueta: "Nombre" }]}
      renderFila={(t) => t.nombre}
    />
  );
}
