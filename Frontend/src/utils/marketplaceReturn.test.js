import { beforeEach, describe, expect, it } from "vitest";
import { marketplaceReturnUrl, rememberMarketplace } from "./marketplaceReturn";

describe("marketplaceReturnUrl", () => {
  beforeEach(() => sessionStorage.clear());

  it("opens the plain marketplace when none was visited", () => {
    expect(marketplaceReturnUrl("live_animal")).toBe("/marketplace");
    expect(marketplaceReturnUrl("equipment")).toBe("/marketplace?category=equipment");
  });

  it("returns to the last search with its filters", () => {
    rememberMarketplace("?search=pied", "search=pied&sex=female");
    const url = new URL(marketplaceReturnUrl("live_animal"), "https://example.test");
    expect(url.searchParams.get("search")).toBe("pied");
    expect(url.searchParams.get("filters")).toBe("search=pied&sex=female");
  });

  it("forgets the filters once they are cleared, and keeps the two categories apart", () => {
    rememberMarketplace("?category=equipment&filters=old", "");
    expect(marketplaceReturnUrl("equipment")).toBe("/marketplace?category=equipment");
    expect(marketplaceReturnUrl("live_animal")).toBe("/marketplace");
  });
});
