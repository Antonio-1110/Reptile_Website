import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ThemePicker from "./ThemePicker";

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("ThemePicker", () => {
  it("offers the four looks with kraft paper chosen by default", () => {
    render(<ThemePicker />);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("radio", { name: "Kraft paper" })).toBeChecked();
  });

  it("switches the site's look and keeps other pickers in step", () => {
    render(<><ThemePicker /><ThemePicker compact /></>);
    fireEvent.click(screen.getAllByRole("radio", { name: "Cool slate" })[0]);
    expect(document.documentElement.dataset.theme).toBe("slate");
    expect(window.localStorage.getItem("reptilian-theme")).toBe("slate");
    for (const radio of screen.getAllByRole("radio", { name: "Cool slate" })) expect(radio).toBeChecked();
  });
});
