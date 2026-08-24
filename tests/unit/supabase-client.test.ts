import { describe, it, expect, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");

import { createBrowserSupabaseClient } from "@/lib/supabase/client";

describe("createBrowserSupabaseClient", () => {
  it("builds a client without throwing when env vars are present", () => {
    expect(() => createBrowserSupabaseClient()).not.toThrow();
  });
});
