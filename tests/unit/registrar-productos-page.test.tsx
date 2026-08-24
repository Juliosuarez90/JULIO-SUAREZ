import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/domain/registroProductos", () => ({
  listarChequeosRecientes: vi.fn().mockResolvedValue([
    {
      id: "chq-1",
      placa: "AB123CD",
      tipoServicio: "Lavado completo",
      fechaHora: "2026-08-23T10:00:00Z",
      tieneProductos: false,
    },
    {
      id: "chq-2",
      placa: "XY987ZW",
      tipoServicio: "Lavado básico",
      fechaHora: "2026-08-23T09:00:00Z",
      tieneProductos: true,
    },
  ]),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));

import RegistrarProductosPage from "@/app/productos/registrar/page";

describe("RegistrarProductosPage", () => {
  it("lista los chequeos recientes con placa, tipo de servicio y estado de productos", async () => {
    const jsx = await RegistrarProductosPage();
    render(jsx);

    expect(screen.getByText(/AB123CD/)).toBeInTheDocument();
    expect(screen.getByText(/Lavado completo/)).toBeInTheDocument();
    expect(screen.getByText(/pendiente/i)).toBeInTheDocument();

    expect(screen.getByText(/XY987ZW/)).toBeInTheDocument();
    expect(screen.getByText("✅")).toBeInTheDocument();
  });

  it("cada fila enlaza al formulario de ese chequeo", async () => {
    const jsx = await RegistrarProductosPage();
    render(jsx);

    const link = screen.getByRole("link", { name: /AB123CD/ });
    expect(link).toHaveAttribute("href", "/productos/registrar/chq-1");
  });
});
