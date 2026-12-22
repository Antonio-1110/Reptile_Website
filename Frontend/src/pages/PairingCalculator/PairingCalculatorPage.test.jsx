import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import PairingCalculatorPage from "./PairingCalculatorPage";

vi.mock("../../api/listingsApi", () => ({
  getSpecies: vi.fn(async () => [{ id: 1, name: "Ball Pythons" }, { id: 2, name: "Corn Snakes" }]),
}));
vi.mock("../../api/geneticsApi", async (importOriginal) => ({
  ...(await importOriginal()),
  getGenes: vi.fn(async () => [{ id: 10, species: 1, name: "Pied", inheritance: "recessive", superForm: "", aliases: [] }]),
  calculatePairing: vi.fn(async () => ({
    outcomes: [
      { chance: 0.25, fraction: "1/4", visual: ["Pied"], het: [] },
      { chance: 0.75, fraction: "3/4", visual: [], het: [{ gene: "Pied", chance: 0.6667 }] },
    ],
    moreOutcomes: 0, lineBred: [], notes: [],
  })),
}));

describe("PairingCalculatorPage", () => {
  it("offers only species with genes and shows the odds", async () => {
    render(<MemoryRouter><PairingCalculatorPage /></MemoryRouter>);
    const species = await screen.findByRole("combobox");
    expect(screen.queryByRole("option", { name: /Corn/ })).toBeNull();
    fireEvent.change(species, { target: { value: "1" } });
    const [addToFirst] = screen.getAllByRole("combobox", { name: /Add a gene/ });
    fireEvent.change(addToFirst, { target: { value: "10" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Calculate odds" }));
    expect(await screen.findByText("67% het Pied")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();
  });
});
