import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_TEST_URL!,
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY!
);

describe("initial schema", () => {
  it("seeds exactly 14 active checklist points in order", async () => {
    const { data, error } = await supabase
      .from("puntos_checklist")
      .select("nombre, orden")
      .order("orden", { ascending: true });

    expect(error).toBeNull();
    expect(data).toHaveLength(14);
    expect(data![0]).toEqual({ nombre: "Retrovisores", orden: 1 });
    expect(data![13]).toEqual({ nombre: "Cajón o Platabanda", orden: 14 });
  });
});
