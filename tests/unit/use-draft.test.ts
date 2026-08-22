import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDraft } from "@/lib/forms/useDraft";

beforeEach(() => window.sessionStorage.clear());

describe("useDraft", () => {
  it("persists and restores form state across remounts", () => {
    const { result, unmount } = renderHook(() => useDraft("chequeo-nuevo", { tipoServicio: "" }));
    act(() => result.current[1]({ tipoServicio: "Lavado completo" }));
    unmount();

    const { result: result2 } = renderHook(() => useDraft("chequeo-nuevo", { tipoServicio: "" }));
    expect(result2.current[0]).toEqual({ tipoServicio: "Lavado completo" });
  });

  it("clears the persisted draft", () => {
    const { result } = renderHook(() => useDraft("chequeo-nuevo", { tipoServicio: "" }));
    act(() => result.current[1]({ tipoServicio: "Lavado completo" }));
    act(() => result.current[2]());

    expect(window.sessionStorage.getItem("draft:chequeo-nuevo")).toBeNull();
  });
});
