"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    setError(null);
    const supabase = createBrowserSupabaseClient();
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setError("No se pudo cerrar sesión, intenta de nuevo");
        return;
      }
      router.push("/login");
    } catch {
      setError("No se pudo cerrar sesión, intenta de nuevo");
    }
  }

  return (
    <div className="text-right">
      <button onClick={handleLogout} className="text-sm text-gray-600 underline">
        Cerrar sesión
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
