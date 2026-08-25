import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { DOMINIO_INTERNO } from "@/lib/domain/usuarios";

const USUARIO_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export async function POST(request: Request) {
  const { usuario, password } = await request.json();

  if (!usuario || !password) {
    return NextResponse.json({ error: "Usuario y contraseña son obligatorios" }, { status: 400 });
  }

  if (!USUARIO_PATTERN.test(usuario)) {
    return NextResponse.json(
      { error: "El usuario solo puede tener letras, números, punto, guion o guion bajo" },
      { status: 400 }
    );
  }

  const email = `${usuario.trim().toLowerCase()}@${DOMINIO_INTERNO}`;

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;

  if (!token) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const userClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    }
  );

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser(token);

  if (userError || !user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  // Read as the caller (RLS-scoped via their own token), not as the
  // service role: perfiles has no write policy for authenticated, so
  // this read carries no elevated privilege — least-privilege access,
  // the service-role key stays reserved for the account-creation call
  // below, which is the one operation that genuinely needs it.
  const { data: perfil, error: perfilError } = await userClient
    .from("perfiles")
    .select("es_master")
    .eq("id", user.id)
    .single();

  if (perfilError || !perfil?.es_master) {
    return NextResponse.json({ error: "Solo el usuario master puede crear cuentas nuevas" }, { status: 403 });
  }

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (createError) {
    return NextResponse.json({ error: createError.message }, { status: 400 });
  }

  return NextResponse.json({ id: created.user.id, email: created.user.email });
}
