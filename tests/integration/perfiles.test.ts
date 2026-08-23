import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let userId: string;

afterAll(async () => {
  if (userId) {
    await supabase.auth.admin.deleteUser(userId);
  }
});

describe("perfiles", () => {
  it("un usuario nuevo obtiene automáticamente un perfil con es_master en false", async () => {
    const { data: user, error: userError } = await supabase.auth.admin.createUser({
      email: `perfil-test-${Date.now()}@lavado.test`,
      password: "clave-segura-123",
      email_confirm: true,
    });
    expect(userError).toBeNull();
    userId = user!.user!.id;

    const { data: perfil, error: perfilError } = await supabase
      .from("perfiles")
      .select("es_master")
      .eq("id", userId)
      .single();

    expect(perfilError).toBeNull();
    expect(perfil?.es_master).toBe(false);
  });
});
