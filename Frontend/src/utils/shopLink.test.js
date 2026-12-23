import { describe, expect, it } from "vitest";
import { lineShareShopHref, shopLinkLabel, shopPath, shopShareUrl, shopUrl } from "./shopLink";

describe("shop links", () => {
  it("builds the short link from the username", () => {
    expect(shopPath("gecko_garden")).toBe("/@gecko_garden");
    expect(shopUrl("gecko_garden", "https://www.reptilian.app")).toBe("https://www.reptilian.app/@gecko_garden");
    expect(shopPath("a+b")).toBe("/@a%2Bb");
  });

  it("shows the link without www", () => {
    expect(shopLinkLabel("gecko_garden", "www.reptilian.app")).toBe("reptilian.app/@gecko_garden");
  });

  it("shares the preview page on LINE", () => {
    const t = (key, values) => `${values.name} ${values.url}`;
    expect(shopShareUrl("gecko_garden", "https://www.reptilian.app")).toBe("https://www.reptilian.app/s/shops/gecko_garden");
    const href = lineShareShopHref(t, { username: "gecko_garden", displayName: "Gecko Garden" }, "https://www.reptilian.app");
    expect(decodeURIComponent(href.split("text=")[1])).toBe("Gecko Garden https://www.reptilian.app/s/shops/gecko_garden");
  });
});
