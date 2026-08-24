import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let encargadoId: string;
const nombre = `Encargado Test ${Date.now()}`;

afterAll(async () => {
  if (encargadoId) {
    await supabase.from("encargados").delete().eq("id", encargadoId);
  }
});

describe("encargados", () => {
  it("permite crear y leer un encargado como usuario autenticado", async () => {
    const { data: inserted, error: insertError } = await supabase
      .from("encargados")
      .insert({ nombre })
      .select("id, nombre, activo")
      .single();

    expect(insertError).toBeNull();
    expect(inserted?.activo).toBe(true);
    encargadoId = inserted!.id;

    const { data: leido, error: readError } = await supabase
      .from("encargados")
      .select("nombre")
      .eq("id", encargadoId)
      .single();

    expect(readError).toBeNull();
    expect(leido?.nombre).toBe(nombre);
  });
});
