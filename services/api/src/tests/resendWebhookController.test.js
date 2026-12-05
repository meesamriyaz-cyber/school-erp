import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  eventExists: vi.fn(), eventCreate: vi.fn(), notificationFindOne: vi.fn(),
  notificationUpdateOne: vi.fn(), guardianFindOne: vi.fn(), guardianUpdateOne: vi.fn(),
  communicationFindOne: vi.fn(), communicationUpdateOne: vi.fn(),
}));
vi.mock("../models/ProviderWebhookEvent.js", () => ({ default: { exists: mocks.eventExists, create: mocks.eventCreate } }));
vi.mock("../models/Notification.js", () => ({ default: { findOne: mocks.notificationFindOne, updateOne: mocks.notificationUpdateOne } }));
vi.mock("../models/Guardian.js", () => ({ default: { findOne: mocks.guardianFindOne, updateOne: mocks.guardianUpdateOne } }));
vi.mock("../models/GuardianCommunication.js", () => ({ default: { findOne: mocks.communicationFindOne, updateOne: mocks.communicationUpdateOne } }));

import crypto from "node:crypto";
import mongoose from "mongoose";
import { receiveResendWebhook } from "../controllers/resendWebhookController.js";

const secretBytes = Buffer.from("test-resend-webhook-secret");
const secret = "whsec_" + secretBytes.toString("base64");
const eventId = "evt_test_001";
const notificationId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const emailId = "re_123456789";
const tenantId = "bbbbbbbbbbbbbbbbbbbbbbbb";

function makeRequest(type = "email.delivered") {
  const payload = {
    type, created_at: "2026-12-05T02:00:00.000Z",
    data: { email_id: emailId, tags: [
      { name: "purpose", value: "school_notification" },
      { name: "notification_id", value: notificationId },
      { name: "guardian_id", value: "cccccccccccccccccccccccc" },
    ] },
  };
  const raw = Buffer.from(JSON.stringify(payload));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = crypto.createHmac("sha256", secretBytes)
    .update(Buffer.concat([Buffer.from(`${eventId}.${timestamp}.`), raw])).digest("base64");
  return {
    body: raw,
    get: (name) => ({
      "svix-id": eventId, "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    })[name.toLowerCase()],
  };
}
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
const query = (value) => ({ session: vi.fn().mockResolvedValue(value) });

describe("Resend delivery webhook correlation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_WEBHOOK_SECRET = secret;
    mocks.eventExists.mockReturnValue({ session: vi.fn().mockResolvedValue(false) });
    mocks.eventCreate.mockResolvedValue([{}]);
    mocks.notificationFindOne.mockReturnValue(query({
      _id: notificationId, tenantId, emailDeliveryStatus: "accepted",
      emailDeliveryUpdatedAt: null, emailDeliveredAt: null,
    }));
    mocks.notificationUpdateOne.mockResolvedValue({ matchedCount: 1 });
    vi.spyOn(mongoose, "startSession").mockResolvedValue({
      withTransaction: async (fn) => fn(), endSession: vi.fn(),
    });
  });

  it("correlates school notification callbacks to the notification, not guardian OTP fields", async () => {
    const req = makeRequest();
    const res = response();
    await receiveResendWebhook(req, res, vi.fn());
    expect(mocks.notificationUpdateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: notificationId, tenantId }),
      { $set: expect.objectContaining({
        emailMessageId: emailId, emailDeliveryStatus: "delivered",
        emailDeliveredAt: new Date("2026-12-05T02:00:00.000Z"),
      }) },
      { session: expect.any(Object) },
    );
    expect(mocks.guardianUpdateOne).not.toHaveBeenCalled();
    expect(mocks.eventCreate).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("rejects stale webhook timestamps", async () => {
    const req = makeRequest();
    req.get = (name) => {
      if (name.toLowerCase() === "svix-timestamp") return "1";
      return makeRequest().get(name);
    };
    const res = response();
    await receiveResendWebhook(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(401);
    expect(mocks.eventCreate).not.toHaveBeenCalled();
  });
});
