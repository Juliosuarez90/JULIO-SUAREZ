import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarActivos = vi.fn().mockResolvedValue([
  { id: "enc-1", nombre: "Carlos Ramírez", activo: true },
  { id: "enc-2", nombre: "Ana Torres", activo: true },
]);
const crearItem = vi.fn().mockResolvedValue({ id: "enc-3", nombre: "Luis Mora", activo: true });
vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: (...args: unknown[]) => listarActivos(...args),
  crearItem: (...args: unknown[]) => crearItem(...args),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import { EncargadoPicker } from "@/components/EncargadoPicker";

describe("EncargadoPicker", () => {
  it("carga los encargados activos y emite el id del seleccionado", async () => {
    const onChange = vi.fn();
    render(<EncargadoPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Carlos Ramírez")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/encargado/i), {
      target: { value: "enc-2" },
    });

    expect(onChange).toHaveBeenCalledWith("enc-2");
  });

  it("permite agregar un encargado nuevo y lo auto-selecciona por id", async () => {
    const onChange = vi.fn();
    render(<EncargadoPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Carlos Ramírez")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.change(screen.getByLabelText(/nuevo encargado/i), {
      target: { value: "Luis Mora" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() =>
      expect(crearItem).toHaveBeenCalledWith(expect.anything(), "encargados", {
        nombre: "Luis Mora",
        activo: true,
      })
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("enc-3"));
  });
});
