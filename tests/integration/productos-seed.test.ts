import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

describe("seed de productos", () => {
  it("siembra los 10 productos iniciales, cada uno con su unidad de medida", async () => {
    const { data, error } = await supabase
      .from("productos")
      .select("nombre, unidad_medida, activo")
      .in("nombre", [
        "Silicón de caucho",
        "Silicón de tablero",
        "Desengrasante medio",
        "Desengrasante automotriz",
        "Jabón",
        "Shampoo",
        "Fórmula marina",
        "Papeles posapiés",
        "Restaurador de plásticos",
        "Ambientador",
      ]);

    expect(error).toBeNull();
    expect(data).toHaveLength(10);
    expect(data!.every((p) => p.activo)).toBe(true);

    const porNombre = new Map(data!.map((p) => [p.nombre, p.unidad_medida]));
    expect(porNombre.get("Shampoo")).toBe("ml");
    expect(porNombre.get("Papeles posapiés")).toBe("unidades");
    expect(porNombre.get("Ambientador")).toBe("aplicaciones");
  });
});
