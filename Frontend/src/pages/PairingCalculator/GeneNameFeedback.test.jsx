import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import GeneNameFeedback from "./GeneNameFeedback";

vi.mock("../../api/authApi", async (importOriginal) => ({ ...(await importOriginal()), isLoggedIn: vi.fn(() => true) }));
vi.mock("../../api/geneticsApi", async (importOriginal) => ({ ...(await importOriginal()), suggestGeneName: vi.fn(async () => ({ id: 1 })) }));

import { isLoggedIn } from "../../api/authApi";
import { suggestGeneName } from "../../api/geneticsApi";

const GENES = [
  { id: 10, name: "Pied", nameZh: "派" },
  { id: 11, name: "GHI", nameZh: "" },
];
const renderIt = () => render(<MemoryRouter><GeneNameFeedback genes={GENES} /></MemoryRouter>);

describe("GeneNameFeedback", () => {
  it("sends a keeper's name for a gene", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Suggest a better name" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Gene" }), { target: { value: "10" } });
    expect(screen.getByText("We show it as 派.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "The Chinese name you'd use" }), { target: { value: " 白斑 " } });
    fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Thanks!");
    expect(suggestGeneName).toHaveBeenCalledWith(10, "白斑", "");
  });

  it("asks for a gene and a name before sending", () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Suggest a better name" }));
    fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a gene");
    fireEvent.change(screen.getByRole("combobox", { name: "Gene" }), { target: { value: "11" } });
    expect(screen.getByText(/no Chinese name yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Type the name you'd use.");
  });

  it("shows an error when sending fails", async () => {
    suggestGeneName.mockRejectedValueOnce(new Error("offline"));
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Suggest a better name" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Gene" }), { target: { value: "10" } });
    fireEvent.change(screen.getByRole("textbox", { name: "The Chinese name you'd use" }), { target: { value: "白斑" } });
    fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in", () => {
    isLoggedIn.mockReturnValue(false);
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Suggest a better name" }));
    expect(screen.getByRole("link", { name: "Sign in to suggest a name" })).toHaveAttribute("href", "/signin?next=%2F");
  });
});
