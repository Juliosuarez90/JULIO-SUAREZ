"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VehiculoPicker } from "@/components/VehiculoPicker";
import { FallaForm } from "@/components/FallaForm";
import { BackLink } from "@/components/BackLink";

export default function FallaSueltaPage() {
  const router = useRouter();
  const [vehiculoId, setVehiculoId] = useState<string | null>(null);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Reportar falla</h1>
      <VehiculoPicker value={vehiculoId ?? ""} onChange={setVehiculoId} />
      {/* No hay listado de fallas en v1; el historial vive en /reportes. */}
      <FallaForm
        vehiculoId={vehiculoId}
        chequeoItemId={null}
        onCreated={() => router.push("/reportes")}
      />
    </main>
  );
}
