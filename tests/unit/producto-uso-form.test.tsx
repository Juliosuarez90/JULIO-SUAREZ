import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductoUsoForm } from "@/components/ProductoUsoForm";

const productos = [
  { id: "prod-1", nombre: "Shampoo", unidadMedida: "litros", stockActual: 50, stockMinimo: 5, activo: true },
  { id: "prod-2", nombre: "Cera", unidadMedida: "litros", stockActual: 20, stockMinimo: 2, activo: true },
];

function agregarProducto(productoId: string, cantidad: string) {
  fireEvent.change(screen.getByLabelText(/producto/i), { target: { value: productoId } });
  fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: cantidad } });
  fireEvent.click(screen.getByRole("button", { name: /agregar producto/i }));
}

describe("ProductoUsoForm", () => {
  it("adds a product to the local list without submitting", () => {
    const onSubmit = vi.fn();
    render(<ProductoUsoForm productos={productos} onSubmit={onSubmit} />);

    agregarProducto("prod-1", "2");

    expect(screen.getByText(/shampoo: 2/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits every accumulated product exactly once when finalized", () => {
    const onSubmit = vi.fn();
    render(<ProductoUsoForm productos={productos} onSubmit={onSubmit} />);

    agregarProducto("prod-1", "2");
    agregarProducto("prod-2", "1.5");

    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /finalizar/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith([
      { productoId: "prod-1", cantidad: 2 },
      { productoId: "prod-2", cantidad: 1.5 },
    ]);
  });

  it("does not add to the list when no product is selected", () => {
    const onSubmit = vi.fn();
    render(<ProductoUsoForm productos={productos} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /agregar producto/i }));

    fireEvent.click(screen.getByRole("button", { name: /finalizar/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith([]);
  });
});
