"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { PuntoChecklist } from "@/lib/domain/types";

export default function ChecklistPage() {
  return (
    <CatalogoManager<PuntoChecklist>
      tabla="puntos_checklist"
      titulo="Puntos del checklist"
      ordenarPor="orden"
      campos={[
        { nombre: "nombre", etiqueta: "Nombre del punto" },
        { nombre: "orden", etiqueta: "Orden", tipo: "number" },
      ]}
      renderFila={(p) => `${p.orden}. ${p.nombre}`}
    />
  );
}
