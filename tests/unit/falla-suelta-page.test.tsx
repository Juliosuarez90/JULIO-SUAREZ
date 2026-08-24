import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/FallaForm", () => ({
  FallaForm: ({ vehiculoId }: { vehiculoId: string | null }) => (
    <div data-testid="falla-form">vehiculo:{vehiculoId ?? "none"}</div>
  ),
}));
vi.mock("@/components/VehiculoPicker", () => ({
  VehiculoPicker: () => <div data-testid="vehiculo-picker" />,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import FallaSueltaPage from "@/app/fallas/new/page";

describe("FallaSueltaPage", () => {
  it("renders the vehiculo picker and the falla form", () => {
    render(<FallaSueltaPage />);
    expect(screen.getByTestId("vehiculo-picker")).toBeInTheDocument();
    expect(screen.getByTestId("falla-form")).toBeInTheDocument();
  });
});
