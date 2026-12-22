import { describe, expect, it } from "vitest";
import { emptyOptionClass } from "./optionCountClass";

describe("emptyOptionClass", () => {
  it("dims an option that would show nothing unless it is already picked", () => {
    expect(emptyOptionClass(0, false)).toBe(" is-empty");
    expect(emptyOptionClass(0, true)).toBe("");
    expect(emptyOptionClass(3, false)).toBe("");
    expect(emptyOptionClass(undefined, false)).toBe("");
  });
});
