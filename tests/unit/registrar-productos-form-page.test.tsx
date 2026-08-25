import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ chequeoId: "chq-1" }),
}));

const registrarUsoProducto = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/domain/productos", () => ({
  registrarUsoProducto: (...args: unknown[]) => registrarUsoProducto(...args),
}));

vi.mock("@/lib/auth/useCurrentUser", () => ({
  useCurrentUser: () => ({ user: { id: "user-1" }, loading: false }),
}));

vi.mock("@/lib/domain/catalogos", () => ({
  listarActivos: vi.fn().mockResolvedValue([
    { id: "prod-1", nombre: "Shampoo", unidadMedida: "ml", stockActual: 500, stockMinimo: 50, activo: true },
  ]),
}));

const chequeoSingle = vi.fn().mockResolvedValue({
  data: { tipo_servicio: "Lavado completo", vehiculos: { placa: "ABC123" } },
  error: null,
});
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: chequeoSingle,
        })),
      })),
    })),
  }),
}));

import RegistrarProductosFormPage from "@/app/productos/registrar/[chequeoId]/page";

describe("RegistrarProductosFormPage", () => {
  it("carga los productos activos y permite guardar cantidades", async () => {
    render(<RegistrarProductosFormPage />);

    await waitFor(() => expect(screen.getByText(/Shampoo/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/producto/i), { target: { value: "prod-1" } });
    fireEvent.change(screen.getByLabelText(/cantidad/i), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: /agregar producto/i }));
    fireEvent.click(screen.getByRole("button", { name: /finalizar/i }));

    await waitFor(() =>
      expect(registrarUsoProducto).toHaveBeenCalledWith(
        expect.anything(),
        "chq-1",
        "prod-1",
        120,
        "user-1"
      )
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/productos/registrar"));
  });

  it("muestra la placa y el tipo de servicio del chequeo", async () => {
    render(<RegistrarProductosFormPage />);

    await waitFor(() => expect(screen.getByText(/ABC123 — Lavado completo/)).toBeInTheDocument());
  });
});
