import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const fetchMock = vi.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const getSession = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    auth: { getSession: (...args: unknown[]) => getSession(...args) },
  }),
}));

import CrearUsuarioPage from "@/app/usuarios/nuevo/page";

describe("CrearUsuarioPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
  });

  it("envía usuario, contraseña y el token de la sesión actual a /api/usuarios, y muestra éxito", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ id: "u-1", email: "nueva@optimo.local" }),
    });

    render(<CrearUsuarioPage />);

    fireEvent.change(screen.getByLabelText(/usuario/i), {
      target: { value: "nueva" },
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: "clave-segura-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear cuenta/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/usuarios",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
          body: JSON.stringify({ usuario: "nueva", password: "clave-segura-123" }),
        })
      )
    );
    await waitFor(() =>
      expect(screen.getByText(/cuenta creada para nueva/i)).toBeInTheDocument()
    );
  });

  it("muestra el mensaje de error si la API rechaza la solicitud", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Solo el usuario master puede crear cuentas nuevas" }),
    });

    render(<CrearUsuarioPage />);

    fireEvent.change(screen.getByLabelText(/usuario/i), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: "clave-segura-123" } });
    fireEvent.click(screen.getByRole("button", { name: /crear cuenta/i }));

    await waitFor(() =>
      expect(screen.getByText(/solo el usuario master puede crear cuentas nuevas/i)).toBeInTheDocument()
    );
  });

  it("muestra un error y no llama a fetch si no hay sesión activa", async () => {
    getSession.mockResolvedValue({ data: { session: null } });

    render(<CrearUsuarioPage />);

    fireEvent.change(screen.getByLabelText(/usuario/i), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText(/contraseña/i), { target: { value: "clave-segura-123" } });
    fireEvent.click(screen.getByRole("button", { name: /crear cuenta/i }));

    await waitFor(() =>
      expect(screen.getByText(/tu sesión expiró/i)).toBeInTheDocument()
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
