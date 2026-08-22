import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChecklistForm } from "@/components/ChecklistForm";

const puntos = [
  { id: "p1", nombre: "Retrovisores", orden: 1, activo: true },
  { id: "p2", nombre: "Vidrios", orden: 2, activo: true },
];

describe("ChecklistForm", () => {
  it("defaults every point to excelente and lets the user mark corregir with a required falla description", () => {
    const onSubmit = vi.fn();
    render(<ChecklistForm puntos={puntos} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByLabelText(/corregir.*vidrios/i));
    fireEvent.change(screen.getByLabelText(/descripción de la falla.*vidrios/i), {
      target: { value: "Vidrio trasero rayado" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar chequeo/i }));

    expect(onSubmit).toHaveBeenCalledWith([
      {
        puntoChecklistId: "p1",
        resultado: "excelente",
        notaPertenencias: undefined,
        descripcionFalla: undefined,
      },
      {
        puntoChecklistId: "p2",
        resultado: "corregir",
        notaPertenencias: undefined,
        descripcionFalla: "Vidrio trasero rayado",
      },
    ]);
  });
});
