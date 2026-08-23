"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { listarActivos } from "@/lib/domain/catalogos";
import type { Vehiculo } from "@/lib/domain/types";

interface VehiculoPickerProps {
  value: string;
  onChange: (vehiculoId: string) => void;
}

export function VehiculoPicker({ value, onChange }: VehiculoPickerProps) {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    listarActivos<Vehiculo>(supabase.from.bind(supabase), "vehiculos", "placa").then(setVehiculos);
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
