"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { FallaForm } from "@/components/FallaForm";

export default function FallaSueltaPage() {
  const router = useRouter();
  const [vehiculoId, setVehiculoId] = useState<string | null>(null);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Reportar falla</h1>
      <VehiculoPicker value={vehiculoId ?? ""} onChange={setVehiculoId} />
      <FallaForm
        vehiculoId={vehiculoId}
        chequeoItemId={null}
        onCreated={() => router.push("/fallas")}
      />
    </main>
  );
}
