import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const signInWithPassword = vi.fn().mockResolvedValue({ error: null });
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    auth: { signInWithPassword },
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import LoginPage from "@/app/login/page";

describe("LoginPage", () => {
  beforeEach(() => {
    signInWithPassword.mockReset();
    signInWithPassword.mockResolvedValue({ error: null });
  });

  it("submits email and password to Supabase auth", async () => {
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), {
      target: { value: "operario@lavado.com" },
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: "clave-segura" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ingresar/i }));

    await waitFor(() =>
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: "operario@lavado.com",
        password: "clave-segura",
      })
    );
  });

  it("appends the internal domain when the user types a plain username", async () => {
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), {
      target: { value: "cajera1" },
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: "clave-segura" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ingresar/i }));

    await waitFor(() =>
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: "cajera1@optimo.local",
        password: "clave-segura",
      })
    );
  });

  it("shows a Spanish error message when signInWithPassword rejects (network failure)", async () => {
    signInWithPassword.mockRejectedValue(new Error("network down"));

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/correo/i), {
      target: { value: "operario@lavado.com" },
    });
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: "clave-segura" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ingresar/i }));

    expect(
      await screen.findByText(/no se pudo iniciar sesión, intenta de nuevo/i)
    ).toBeInTheDocument();
  });
});
