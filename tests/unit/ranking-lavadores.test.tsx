import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RankingLavadores } from "@/components/RankingLavadores";

describe("RankingLavadores", () => {
  it("renders each lavador's name and failure count in descending order", () => {
    render(
      <RankingLavadores
        ranking={[
          { id: "u1", nombre: "Ana", total: 5 },
          { id: "u2", nombre: "Luis", total: 2 },
        ]}
      />
    );

    const filas = screen.getAllByRole("row");
    expect(filas[1]).toHaveTextContent("Ana");
    expect(filas[1]).toHaveTextContent("5");
    expect(filas[2]).toHaveTextContent("Luis");
    expect(filas[2]).toHaveTextContent("2");
  });
});
