/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for the Supabase client */
import { describe, it, expect, vi } from "vitest";
import { uploadFallaFoto } from "@/lib/storage/uploadFallaFoto";

function buildSupabaseMock(uploadImpl: () => Promise<{ error: unknown }>) {
  const insert = vi.fn().mockResolvedValue({ error: null });
  return {
    storage: {
      from: vi.fn().mockReturnValue({ upload: vi.fn().mockImplementation(uploadImpl) }),
    },
    from: vi.fn().mockReturnValue({ insert }),
    _insert: insert,
  };
}

const fakeFile = new File(["contenido"], "falla.jpg", { type: "image/jpeg" });

describe("uploadFallaFoto", () => {
  it("retries once after a transient upload failure and then succeeds", async () => {
    let attempts = 0;
    const supabase = buildSupabaseMock(async () => {
      attempts += 1;
      if (attempts === 1) return { error: { message: "network error" } };
      return { error: null };
    });

    const url = await uploadFallaFoto(supabase as any, "falla-1", fakeFile);

    expect(attempts).toBe(2);
    expect(url).toContain("falla-1");
    expect(supabase._insert).toHaveBeenCalled();
  });

  it("throws after the retry also fails", async () => {
    const supabase = buildSupabaseMock(async () => ({ error: { message: "network error" } }));

    await expect(uploadFallaFoto(supabase as any, "falla-1", fakeFile)).rejects.toThrow(
      /network error/i
    );
  });
});
