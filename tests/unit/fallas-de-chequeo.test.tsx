import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const listarFallasDeChequeo = vi.fn();
vi.mock("@/lib/domain/fallas", () => ({
  listarFallasDeChequeo: (...args: unknown[]) => listarFallasDeChequeo(...args),
}));

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({}),
}));

vi.mock("@/components/FallaEditor", () => ({
  FallaEditor: ({ falla }: { falla: { descripcion: string } }) => <li>{falla.descripcion}</li>,
}));

vi.mock("@/components/FallaForm", () => ({
  FallaForm: ({ chequeoId, vehiculoId }: { chequeoId?: string | null; vehiculoId: string | null }) => (
    <div data-testid="falla-form">
      chequeo:{chequeoId ?? "none"} vehiculo:{vehiculoId ?? "none"}
    </div>
  ),
}));

import { FallasDeChequeo } from "@/components/FallasDeChequeo";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("FallasDeChequeo", () => {
  it("lista las fallas del chequeo", async () => {
    listarFallasDeChequeo.mockResolvedValue([
      { id: "f-1", descripcion: "Rayón en el capó", fecha: "", estado: "abierta", puntoChecklist: null },
    ]);

    render(<FallasDeChequeo chequeoId="chq-1" vehiculoId="veh-1" />);

    await waitFor(() => expect(screen.getByText("Rayón en el capó")).toBeInTheDocument());
  });

  it("dice cuándo el chequeo no tiene fallas", async () => {
    listarFallasDeChequeo.mockResolvedValue([]);

    render(<FallasDeChequeo chequeoId="chq-1" vehiculoId="veh-1" />);

    await waitFor(() =>
      expect(screen.getByText(/no tiene fallas registradas/i)).toBeInTheDocument()
    );
  });

  it("abre el formulario enganchado al chequeo y al vehículo", async () => {
    listarFallasDeChequeo.mockResolvedValue([]);

    render(<FallasDeChequeo chequeoId="chq-1" vehiculoId="veh-1" />);
    await waitFor(() => expect(listarFallasDeChequeo).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /agregar falla/i }));

    expect(screen.getByTestId("falla-form")).toHaveTextContent("chequeo:chq-1 vehiculo:veh-1");
  });
});
