import { describe, expect, it } from "vitest";
import { sortOptionsFor } from "./listingSort";

describe("sortOptionsFor", () => {
  it("offers Best match only while there is search text", () => {
    expect(sortOptionsFor(true)[0]).toBe("relevance");
    expect(sortOptionsFor(false)).not.toContain("relevance");
  });
});
