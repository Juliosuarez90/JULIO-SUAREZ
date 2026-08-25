import { describe, it, expect } from "vitest";
import { nombreVisibleDeCorreo } from "@/lib/domain/usuarios";

describe("nombreVisibleDeCorreo", () => {
  it("strips the internal synthetic domain", () => {
    expect(nombreVisibleDeCorreo("cajera1@optimo.local")).toBe("cajera1");
  });

  it("passes through a real email unchanged", () => {
    expect(nombreVisibleDeCorreo("duenio@gmail.com")).toBe("duenio@gmail.com");
  });

  it("returns an em dash for null or undefined", () => {
    expect(nombreVisibleDeCorreo(null)).toBe("—");
    expect(nombreVisibleDeCorreo(undefined)).toBe("—");
  });
});
