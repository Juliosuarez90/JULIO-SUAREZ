import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

const APP_URL = process.env.APP_URL ?? "http://127.0.0.1:3000";

let masterId: string;
let masterAccessToken: string;
let noMasterId: string;
let noMasterAccessToken: string;
let createdUserId: string | null = null;

// Requires a running dev server (`npm run dev`) and `RUN_API_TESTS=1` to
// actually run; skipped by default so `npm test` doesn't require a live server.
describe.skipIf(!process.env.RUN_API_TESTS)("POST /api/usuarios", () => {
  beforeAll(async () => {
    const masterEmail = `master-api-${Date.now()}@lavado.test`;
    const { data: master, error: masterCreateError } = await supabase.auth.admin.createUser({
      email: masterEmail,
      password: "clave-segura-123",
      email_confirm: true,
    });
    expect(masterCreateError).toBeNull();
    masterId = master!.user!.id;

    const { error: masterUpdateError } = await supabase
      .from("perfiles")
      .update({ es_master: true })
      .eq("id", masterId);
    expect(masterUpdateError).toBeNull();

    const { data: masterSession, error: masterSignInError } = await supabase.auth.signInWithPassword({
      email: masterEmail,
      password: "clave-segura-123",
    });
    expect(masterSignInError).toBeNull();
    masterAccessToken = masterSession!.session!.access_token;

    const noMasterEmail = `no-master-api-${Date.now()}@lavado.test`;
    const { data: noMaster, error: noMasterCreateError } = await supabase.auth.admin.createUser({
      email: noMasterEmail,
      password: "clave-segura-123",
      email_confirm: true,
    });
    expect(noMasterCreateError).toBeNull();
    noMasterId = noMaster!.user!.id;

    const { data: noMasterSession, error: noMasterSignInError } = await supabase.auth.signInWithPassword({
      email: noMasterEmail,
      password: "clave-segura-123",
    });
    expect(noMasterSignInError).toBeNull();
    noMasterAccessToken = noMasterSession!.session!.access_token;
  });

  afterAll(async () => {
    if (createdUserId) await supabase.auth.admin.deleteUser(createdUserId);
    if (masterId) await supabase.auth.admin.deleteUser(masterId);
    if (noMasterId) await supabase.auth.admin.deleteUser(noMasterId);
  });

  it("un usuario que no es master recibe 403 y no crea nada", async () => {
    const usuario = `rechazado-${Date.now()}`;
    const email = `${usuario}@optimo.local`;
    const res = await fetch(`${APP_URL}/api/usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${noMasterAccessToken}`,
      },
      body: JSON.stringify({ usuario, password: "clave-segura-123" }),
    });
    expect(res.status).toBe(403);

    // Fallback must be a syntactically valid UUID (the `id` column is
    // `uuid`) — a non-UUID string like "no-existe" would make Postgres
    // error the query (invalid input syntax for type uuid), and `data`
    // would come back `null` regardless of whether anything was created,
    // which would make this assertion vacuous instead of proving the
    // rejected email never got a row.
    const NIL_UUID = "00000000-0000-0000-0000-000000000000";
    const { data, error } = await supabase
      .from("perfiles")
      .select("id")
      .eq("id", (await supabase.auth.admin.listUsers()).data.users.find((u) => u.email === email)?.id ?? NIL_UUID);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("el master puede crear una cuenta nueva sin correo real", async () => {
    const usuario = `nuevo-cajera-${Date.now()}`;
    const email = `${usuario}@optimo.local`;
    const res = await fetch(`${APP_URL}/api/usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${masterAccessToken}`,
      },
      body: JSON.stringify({ usuario, password: "clave-segura-123" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.email).toBe(email);
    createdUserId = body.id;

    const { data: users } = await supabase.auth.admin.listUsers();
    expect(users.users.some((u) => u.email === email)).toBe(true);
  });

  it("rechaza un usuario con @ en el nombre", async () => {
    const res = await fetch(`${APP_URL}/api/usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${masterAccessToken}`,
      },
      body: JSON.stringify({ usuario: "con@arroba", password: "clave-segura-123" }),
    });
    expect(res.status).toBe(400);
  });
});
