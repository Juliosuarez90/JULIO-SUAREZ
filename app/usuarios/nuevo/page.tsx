"use client";

import { useState } from "react";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { BackLink } from "@/components/BackLink";

export default function CrearUsuarioPage() {
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setExito(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setError("Tu sesión expiró, vuelve a iniciar sesión e intenta de nuevo");
        return;
      }
      const res = await fetch("/api/usuarios", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ usuario, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "No se pudo crear la cuenta");
        return;
      }
      setExito(`Cuenta creada para ${usuario}`);
      setUsuario("");
      setPassword("");
    } catch {
      setError("No se pudo crear la cuenta, intenta de nuevo");
    }
  }

  const { submitting, run: submitOnce } = useSubmitOnce(handleSubmit);

  return (
    <main className="mx-auto mt-12 max-w-sm space-y-4 p-4">
      <BackLink />
      <h1 className="text-xl font-semibold">Crear usuario</h1>
      <form onSubmit={submitOnce} className="space-y-4">
        <div>
          <label htmlFor="usuario">Usuario</label>
          <input
            id="usuario"
            type="text"
            required
            pattern="[a-zA-Z0-9_.\-]+"
            title="Sin espacios ni @, solo letras, números, punto, guion o guion bajo"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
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
        {exito && <p className="text-green-700">{exito}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-brand p-2 font-medium text-black hover:bg-brand-dark disabled:opacity-50"
        >
          Crear cuenta
        </button>
      </form>
    </main>
  );
}
