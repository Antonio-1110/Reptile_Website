import { afterEach, describe, expect, it, vi } from "vitest";
import { getSellerApplication, submitSellerApplication } from "./sellerApplicationApi";

const respond = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

describe("sellerApplicationApi", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the account's plan name and API field names", async () => {
    const fetchMock = vi.fn(async () => respond(201, { id: 1, plan: "pro", status: "pending" }));
    vi.stubGlobal("fetch", fetchMock);
    const application = await submitSellerApplication({
      plan: "commercial_paid", shopName: "Gecko Garden", animals: "Geckos", links: "",
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      plan: "pro", shop_name: "Gecko Garden", animals: "Geckos", links: "",
    });
    expect(application.plan).toBe("commercial_paid");
  });

  it("treats a 404 as never having applied", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respond(404, { detail: "none" })));
    expect(await getSellerApplication()).toBeNull();
  });

  it("passes other failures on", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respond(500, {})));
    await expect(getSellerApplication()).rejects.toMatchObject({ status: 500 });
  });
});
