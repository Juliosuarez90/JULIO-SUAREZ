import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("periodo=semana"),
}));

import { PeriodoSelector } from "@/components/PeriodoSelector";

describe("PeriodoSelector", () => {
  it("marca el periodo activo según la URL actual", () => {
    render(<PeriodoSelector />);
    expect(screen.getByRole("button", { name: /esta semana/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: /^hoy$/i })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("navega actualizando el query param periodo al hacer clic", () => {
    render(<PeriodoSelector />);
    fireEvent.click(screen.getByRole("button", { name: /este año/i }));
    expect(push).toHaveBeenCalledWith("/reportes?periodo=anio");
  });
});
