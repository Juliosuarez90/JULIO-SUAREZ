"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { Logo } from "@/components/Logo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function iniciarSesion() {
    setError(null);
    const supabase = createBrowserSupabaseClient();
    const correo = email.includes("@") ? email : `${email.trim().toLowerCase()}@optimo.local`;
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: correo, password });
      if (error) {
        setError("Usuario/correo o contraseña incorrectos");
        return;
      }
      router.push("/");
    } catch {
      setError("No se pudo iniciar sesión, intenta de nuevo");
    }
  }

  // Same guard-against-double-submit pattern as ChecklistForm/ProductoUsoForm:
  // preventDefault stays in the synchronous form handler, the async work runs
  // through useSubmitOnce so the button can be disabled while it is in flight.
  const { submitting, run: iniciarSesionOnce } = useSubmitOnce(iniciarSesion);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    iniciarSesionOnce();
  }

  return (
    <main className="mx-auto mt-24 max-w-sm p-4">
      <div className="mb-6 flex flex-col items-center gap-3">
        <Logo className="h-20 w-auto" />
        <h1 className="text-xl font-semibold">Óptimo</h1>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email">Usuario o correo</label>
          <input
            id="email"
            type="text"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border p-2"
          />
        </div>
        {error && <p className="text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-brand p-2 font-medium text-black hover:bg-brand-dark disabled:opacity-50"
        >
          Ingresar
        </button>
      </form>
    </main>
  );
}
