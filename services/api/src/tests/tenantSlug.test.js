import { describe, expect, it } from "vitest";
import Tenant from "../models/Tenant.js";

describe("Tenant slug validation", () => {
  it("rejects the reserved platform slug", async () => {
    const tenant = new Tenant({ name: "Reserved Slug School", slug: "platform" });
    await expect(tenant.validate()).rejects.toThrow("reserved for CuttingEdge Enterprises");
  });

  it("normalizes valid school slugs", async () => {
    const tenant = new Tenant({ name: "Green Valley School", slug: "Green-Valley" });
    await expect(tenant.validate()).resolves.toBeUndefined();
    expect(tenant.slug).toBe("green-valley");
  });
});
