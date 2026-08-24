"use client";

import { CatalogoSoloLectura } from "@/components/CatalogoSoloLectura";
import type { PuntoChecklist } from "@/lib/domain/types";

export default function ChecklistPage() {
  return (
    <CatalogoSoloLectura<PuntoChecklist>
      tabla="puntos_checklist"
      titulo="Puntos del checklist"
      ordenarPor="orden"
      renderFila={(p) => `${p.orden}. ${p.nombre}`}
      nota="Los 14 puntos del checklist son fijos en esta versión. Cada chequeo debe evaluarlos todos, por lo que no se pueden agregar ni desactivar puntos desde aquí."
    />
  );
}
