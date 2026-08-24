import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarActivos = vi.fn().mockResolvedValue([
  { id: "lav-1", nombre: "Juan Pérez", activo: true },
  { id: "lav-2", nombre: "María López", activo: true },
]);
const crearItem = vi.fn().mockResolvedValue({ id: "lav-3", nombre: "Pedro Gómez", activo: true });
vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: (...args: unknown[]) => listarActivos(...args),
  crearItem: (...args: unknown[]) => crearItem(...args),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import { LavadoresPicker } from "@/components/LavadoresPicker";

describe("LavadoresPicker", () => {
  it("carga los lavadores activos y permite seleccionar por checkbox", async () => {
    const onChange = vi.fn();
    render(<LavadoresPicker value={[]} onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Juan Pérez")).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText("Juan Pérez"));
    expect(onChange).toHaveBeenCalledWith(["lav-1"]);
  });

  it("permite agregar un lavador nuevo sin salir de la pantalla", async () => {
    const onChange = vi.fn();
    render(<LavadoresPicker value={[]} onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Juan Pérez")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.change(screen.getByLabelText(/nuevo lavador/i), {
      target: { value: "Pedro Gómez" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() =>
      expect(crearItem).toHaveBeenCalledWith(expect.anything(), "lavadores", {
        nombre: "Pedro Gómez",
        activo: true,
      })
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(["lav-3"]));
  });
});
