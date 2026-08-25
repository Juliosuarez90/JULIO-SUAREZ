import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useParams: () => ({ chequeoId: "chq-1" }),
}));

const obtenerChequeo = vi.fn();
vi.mock("@/lib/domain/chequeos", () => ({
  obtenerChequeo: (...args: unknown[]) => obtenerChequeo(...args),
}));

const listarUsosProductoDeChequeo = vi.fn();
vi.mock("@/lib/domain/registroProductos", () => ({
  listarUsosProductoDeChequeo: (...args: unknown[]) => listarUsosProductoDeChequeo(...args),
}));

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({}),
}));

vi.mock("@/components/FallasDeChequeo", () => ({
  FallasDeChequeo: ({ chequeoId }: { chequeoId: string }) => (
    <div data-testid="fallas-de-chequeo">{chequeoId}</div>
  ),
}));

import DetalleChequeoPage from "@/app/chequeos/[chequeoId]/page";

beforeEach(() => {
  vi.clearAllMocks();
  obtenerChequeo.mockResolvedValue({
    id: "chq-1",
    fechaHora: "2026-08-20T14:00:00.000Z",
    tipoServicio: "Lavado completo",
    vehiculoId: "veh-1",
    placa: "ABC123",
    marcaModelo: "Toyota Corolla",
    encargadoNombre: "Ana",
    lavadoresNombres: ["Luis", "Pedro"],
    notasPertenencias: null,
    checklistCompletado: true,
  });
  listarUsosProductoDeChequeo.mockResolvedValue([
    {
      productoNombre: "Shampoo",
      unidadMedida: "ml",
      cantidad: 120,
      registradoPorNombre: "cajera1",
    },
  ]);
});

describe("DetalleChequeoPage", () => {
  it("muestra el resumen del chequeo", async () => {
    render(<DetalleChequeoPage />);

    await waitFor(() => expect(screen.getByText("ABC123 — Toyota Corolla")).toBeInTheDocument());
    expect(screen.getByText("Lavado completo")).toBeInTheDocument();
    expect(screen.getByText("Luis, Pedro")).toBeInTheDocument();
  });

  it("muestra quién registró cada producto usado", async () => {
    render(<DetalleChequeoPage />);

    await waitFor(() =>
      expect(screen.getByText(/Shampoo — 120 ml — registrado por cajera1/)).toBeInTheDocument()
    );
  });

  it("monta las fallas del chequeo", async () => {
    render(<DetalleChequeoPage />);

    await waitFor(() =>
      expect(screen.getByTestId("fallas-de-chequeo")).toHaveTextContent("chq-1")
    );
  });
});
