import { describe, expect, it } from "vitest";
import { NOTIFICATION_DELIVERY_STATUSES } from "../models/Notification.js";

describe("provider delivery state contract", () => {
  it("keeps provider acceptance and final delivery separate from in-app delivery", () => {
    expect(NOTIFICATION_DELIVERY_STATUSES).toEqual(["pending", "processing", "delivered", "failed", "cancelled"]);
  });
});
