import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const actualizarFalla = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/domain/fallas", () => ({
  actualizarFalla: (...args: unknown[]) => actualizarFalla(...args),
}));

const uploadFallaFoto = vi.fn().mockResolvedValue("ruta/nueva.jpg");
vi.mock("@/lib/storage/uploadFallaFoto", () => ({
  uploadFallaFoto: (...args: unknown[]) => uploadFallaFoto(...args),
}));

const listarFotosDeFalla = vi.fn();
const borrarFallaFoto = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/storage/fallaFotos", () => ({
  listarFotosDeFalla: (...args: unknown[]) => listarFotosDeFalla(...args),
  borrarFallaFoto: (...args: unknown[]) => borrarFallaFoto(...args),
}));

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({}),
}));

import { FallaEditor } from "@/components/FallaEditor";

const falla = {
  id: "falla-1",
  descripcion: "Rayón en la puerta",
  fecha: "2026-08-20T14:00:00.000Z",
  estado: "abierta" as const,
  puntoChecklist: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  listarFotosDeFalla.mockResolvedValue([
    { id: "foto-1", ruta: "falla-1/uno.jpg", url: "https://firmada/uno.jpg" },
  ]);
});

describe("FallaEditor", () => {
  it("marca como agregada después una falla sin punto de checklist", async () => {
    render(<FallaEditor falla={falla} onActualizada={vi.fn()} />);
    expect(screen.getByText(/agregada después/)).toBeInTheDocument();
  });

  it("guarda la descripción editada y avisa al padre", async () => {
    const onActualizada = vi.fn();
    render(<FallaEditor falla={falla} onActualizada={onActualizada} />);

    fireEvent.click(screen.getByRole("button", { name: /editar/i }));
    fireEvent.change(screen.getByLabelText(/descripción de la falla/i), {
      target: { value: "Rayón en la puerta trasera izquierda" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));

    await waitFor(() =>
      expect(actualizarFalla).toHaveBeenCalledWith(
        expect.anything(),
        "falla-1",
        "Rayón en la puerta trasera izquierda"
      )
    );
    await waitFor(() => expect(onActualizada).toHaveBeenCalled());
  });

  it("muestra las fotos firmadas de la falla", async () => {
    render(<FallaEditor falla={falla} onActualizada={vi.fn()} />);

    await waitFor(() =>
      expect(screen.getByAltText(/foto de la falla/i)).toHaveAttribute(
        "src",
        "https://firmada/uno.jpg"
      )
    );
  });

  it("sube las fotos nuevas y recarga la galería", async () => {
    render(<FallaEditor falla={falla} onActualizada={vi.fn()} />);
    await waitFor(() => expect(listarFotosDeFalla).toHaveBeenCalledTimes(1));

    const archivo = new File(["x"], "cliente.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText(/agregar fotos/i), { target: { files: [archivo] } });

    await waitFor(() =>
      expect(uploadFallaFoto).toHaveBeenCalledWith(expect.anything(), "falla-1", archivo)
    );
    await waitFor(() => expect(listarFotosDeFalla).toHaveBeenCalledTimes(2));
  });

  it("quita una foto por su id y su ruta en el bucket", async () => {
    render(<FallaEditor falla={falla} onActualizada={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /quitar/i })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /quitar/i }));

    await waitFor(() =>
      expect(borrarFallaFoto).toHaveBeenCalledWith(
        expect.anything(),
        "foto-1",
        "falla-1/uno.jpg"
      )
    );
  });
});
