import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarActivos = vi.fn().mockResolvedValue([
  { id: "ts-1", nombre: "Lavado completo", activo: true },
  { id: "ts-2", nombre: "Lavado básico", activo: true },
]);
const crearItem = vi.fn().mockResolvedValue({ id: "ts-3", nombre: "Encerado", activo: true });
vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: (...args: unknown[]) => listarActivos(...args),
  crearItem: (...args: unknown[]) => crearItem(...args),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({ from: vi.fn() }),
}));

import { TipoServicioPicker } from "@/components/TipoServicioPicker";

describe("TipoServicioPicker", () => {
  it("carga los tipos activos y permite seleccionar uno", async () => {
    const onChange = vi.fn();
    render(<TipoServicioPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Lavado completo")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/tipo de servicio/i), {
      target: { value: "Lavado básico" },
    });

    expect(onChange).toHaveBeenCalledWith("Lavado básico");
  });

  it("permite agregar un tipo nuevo sin salir de la pantalla", async () => {
    const onChange = vi.fn();
    render(<TipoServicioPicker value="" onChange={onChange} />);

    await waitFor(() => expect(screen.getByText("Lavado completo")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.change(screen.getByLabelText(/nuevo tipo de servicio/i), {
      target: { value: "Encerado" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() =>
      expect(crearItem).toHaveBeenCalledWith(expect.anything(), "tipos_servicio", {
        nombre: "Encerado",
        activo: true,
      })
    );
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("Encerado"));
  });
});
