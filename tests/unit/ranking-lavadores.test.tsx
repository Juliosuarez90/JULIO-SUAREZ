import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RankingLavadores } from "@/components/RankingLavadores";

describe("RankingLavadores", () => {
  it("renders each lavador's email and failure count in descending order", () => {
    render(
      <RankingLavadores
        ranking={[
          { usuarioId: "u1", email: "ana@lavado.com", totalFallas: 5 },
          { usuarioId: "u2", email: "luis@lavado.com", totalFallas: 2 },
        ]}
      />
    );

    const filas = screen.getAllByRole("row");
    expect(filas[1]).toHaveTextContent("ana@lavado.com");
    expect(filas[1]).toHaveTextContent("5");
    expect(filas[2]).toHaveTextContent("luis@lavado.com");
    expect(filas[2]).toHaveTextContent("2");
  });
});
