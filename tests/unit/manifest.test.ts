import { describe, it, expect } from "vitest";
import manifest from "@/app/manifest";

describe("PWA manifest", () => {
  it("declares a standalone display mode and two icon sizes", () => {
    const result = manifest();
    expect(result.display).toBe("standalone");
    expect(result.icons?.map((i) => i.sizes)).toEqual(["192x192", "512x512"]);
  });
});
