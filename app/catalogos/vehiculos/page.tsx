"use client";

import { CatalogoManager } from "@/components/CatalogoManager";
import type { Vehiculo } from "@/lib/domain/types";

export default function VehiculosPage() {
  return (
    <CatalogoManager<Vehiculo>
      tabla="vehiculos"
      titulo="Vehículos"
      ordenarPor="placa"
      campos={[
        { nombre: "placa", etiqueta: "Placa" },
        { nombre: "marca_modelo", etiqueta: "Marca / Modelo" },
        { nombre: "tipo", etiqueta: "Tipo" },
        { nombre: "color", etiqueta: "Color" },
      ]}
      renderFila={(v) => `${v.placa} — ${v.marcaModelo} (${v.color})`}
    />
  );
}
