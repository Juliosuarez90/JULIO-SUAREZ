import { describe, it, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const getUser = vi.fn().mockRejectedValue(new Error("network down"));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    auth: { getUser },
  }),
}));

import { useCurrentUser } from "@/lib/auth/useCurrentUser";

describe("useCurrentUser", () => {
  it("stops loading and keeps user null when getUser() rejects", async () => {
    const { result } = renderHook(() => useCurrentUser());

    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.user).toBeNull();
  });
});
