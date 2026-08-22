"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import { mapRowToCamelCase } from "@/lib/domain/casing";
import type { Vehiculo } from "@/lib/domain/types";

interface VehiculoPickerProps {
  value: string;
  onChange: (vehiculoId: string) => void;
}

export function VehiculoPicker({ value, onChange }: VehiculoPickerProps) {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Record<string, unknown>>(supabase.from.bind(supabase), "vehiculos", "placa").then(
      (rows) => setVehiculos(rows.map((row) => mapRowToCamelCase<Vehiculo>(row)))
    );
  }, []);

  return (
    <div>
      <label htmlFor="vehiculo">Vehículo</label>
      <select
        id="vehiculo"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded border p-2"
      >
        <option value="">Seleccione un vehículo</option>
        {vehiculos.map((v) => (
          <option key={v.id} value={v.id}>
            {v.placa} — {v.marcaModelo}
          </option>
        ))}
      </select>
    </div>
  );
}
