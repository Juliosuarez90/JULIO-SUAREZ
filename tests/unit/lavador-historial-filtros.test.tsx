import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const push = vi.fn();
const searchParams = new URLSearchParams("lavadorId=lav-1&periodo=semana");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => searchParams,
}));

import { LavadorHistorialFiltros } from "@/components/LavadorHistorialFiltros";

const lavadores = [
  { id: "lav-1", nombre: "Luis", activo: true },
  { id: "lav-2", nombre: "Pedro", activo: true },
];

describe("LavadorHistorialFiltros", () => {
  it("refleja el lavador y el periodo de la URL actual", () => {
    render(<LavadorHistorialFiltros lavadores={lavadores} />);

    expect(screen.getByLabelText(/lavador/i)).toHaveValue("lav-1");
    expect(screen.getByRole("button", { name: /esta semana/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("conserva el periodo al cambiar de lavador", () => {
    render(<LavadorHistorialFiltros lavadores={lavadores} />);

    fireEvent.change(screen.getByLabelText(/lavador/i), { target: { value: "lav-2" } });

    expect(push).toHaveBeenCalledWith("/reportes/lavadores?lavadorId=lav-2&periodo=semana");
  });

  it("conserva el lavador al cambiar de periodo", () => {
    render(<LavadorHistorialFiltros lavadores={lavadores} />);

    fireEvent.click(screen.getByRole("button", { name: /este año/i }));

    expect(push).toHaveBeenCalledWith("/reportes/lavadores?lavadorId=lav-1&periodo=anio");
  });

  it("no arrastra un lavadorId vacío al query string", () => {
    render(<LavadorHistorialFiltros lavadores={lavadores} />);

    fireEvent.change(screen.getByLabelText(/lavador/i), { target: { value: "" } });

    expect(push).toHaveBeenCalledWith("/reportes/lavadores?periodo=semana");
  });
});
