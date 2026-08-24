import { describe, it, expect, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

let vehiculoId: string;
let vehiculoId2: string;

afterAll(async () => {
  if (vehiculoId) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId);
  }
  if (vehiculoId2) {
    await supabase.from("vehiculos").delete().eq("id", vehiculoId2);
  }
});

describe("vehiculos.color", () => {
  it("acepta y devuelve un color al crear un vehículo", async () => {
    const { data, error } = await supabase
      .from("vehiculos")
      .insert({
        placa: `CL${Date.now()}`,
        marca_modelo: "Test Motors",
        tipo: "sedan",
        color: "Rojo",
      })
      .select("id, color")
      .single();

    expect(error).toBeNull();
    expect(data?.color).toBe("Rojo");
    vehiculoId = data!.id;
  });

  it("una fila existente sin color explícito no falla (default vacío)", async () => {
    const placa = `CL2${Date.now()}`;
    const { data, error } = await supabase
      .from("vehiculos")
      .insert({ placa, marca_modelo: "Test Motors", tipo: "sedan" })
      .select("id, color")
      .single();

    expect(error).toBeNull();
    expect(data?.color).toBe("");
    vehiculoId2 = data!.id;
  });
});
