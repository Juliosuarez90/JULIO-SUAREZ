import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";

const productos = [
  { id: "prod-1", nombre: "Shampoo", unidadMedida: "litros", stockActual: 50, stockMinimo: 5, activo: true },
];

describe("ProductoUsoForm", () => {
  it("submits the selected product and quantity", () => {
    const onSubmit = vi.fn();
    render(<ProductoUsoForm productos={productos} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/producto/i), { target: { value: "prod-1" } });
    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /agregar producto/i }));

    expect(onSubmit).toHaveBeenCalledWith([{ productoId: "prod-1", cantidad: 2 }]);
  });
});
