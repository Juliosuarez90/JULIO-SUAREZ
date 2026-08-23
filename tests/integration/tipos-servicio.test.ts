import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let tipoId: string;
const nombre = `Lavado Test ${Date.now()}`;

afterAll(async () => {
  if (tipoId) {
    await supabase.from("tipos_servicio").delete().eq("id", tipoId);
  }
});

describe("tipos_servicio", () => {
  it("permite crear y leer un tipo de servicio como usuario autenticado", async () => {
    const { data: inserted, error: insertError } = await supabase
      .from("tipos_servicio")
      .insert({ nombre })
      .select("id, nombre, activo")
      .single();

    expect(insertError).toBeNull();
    expect(inserted?.activo).toBe(true);
    tipoId = inserted!.id;

    const { data: leido, error: readError } = await supabase
      .from("tipos_servicio")
      .select("nombre")
      .eq("id", tipoId)
      .single();

    expect(readError).toBeNull();
    expect(leido?.nombre).toBe(nombre);
  });
});
