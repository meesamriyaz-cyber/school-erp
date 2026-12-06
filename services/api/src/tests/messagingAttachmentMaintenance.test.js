import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  policyFind: vi.fn(), attachmentFind: vi.fn(), updateOne: vi.fn(),
  auditCreate: vi.fn(), deletePrivateAttachment: vi.fn(),
}));
vi.mock("../models/ConversationPolicy.js", () => ({ default: { find: mocks.policyFind } }));
vi.mock("../models/MessageAttachment.js", () => ({ default: { find: mocks.attachmentFind, updateOne: mocks.updateOne } }));
vi.mock("../models/MessagingAuditLog.js", () => ({ default: { create: mocks.auditCreate } }));
vi.mock("../services/messagingAttachmentStorage.js", () => ({ deletePrivateAttachment: mocks.deletePrivateAttachment }));
import { maintainMessagingAttachments } from "../services/messagingAttachmentMaintenance.js";

const query = (value) => ({
  select: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  lean: vi.fn().mockResolvedValue(value),
});

describe("messaging attachment cleanup recovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.policyFind.mockReturnValue({ select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([]) });
    mocks.attachmentFind.mockImplementation(() => query([]));
    mocks.updateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.auditCreate.mockResolvedValue({});
  });

  it("retries private storage deletion after cleanup was interrupted", async () => {
    const deleted = { _id: "attachment-1", tenantId: "tenant-1", storageKey: "tenant-1/key" };
    mocks.attachmentFind.mockImplementationOnce(() => query([]))
      .mockImplementationOnce(() => query([]))
      .mockImplementationOnce(() => query([deleted]))
      .mockImplementationOnce(() => query([]))
      .mockImplementationOnce(() => query([]))
      .mockImplementationOnce(() => query([deleted]));
    mocks.deletePrivateAttachment.mockRejectedValueOnce(new Error("storage temporarily unavailable"))
      .mockResolvedValueOnce(undefined);

    await expect(maintainMessagingAttachments()).rejects.toThrow("storage temporarily unavailable");
    const result = await maintainMessagingAttachments();

    expect(result.processed).toBe(0);
    expect(mocks.deletePrivateAttachment).toHaveBeenCalledTimes(2);
    expect(mocks.updateOne).toHaveBeenCalledWith(
      { _id: "attachment-1", tenantId: "tenant-1", status: "deleted", storageDeletedAt: null },
      { $set: { storageDeletedAt: expect.any(Date) } },
    );
  });

  it("limits retention cleanup to terminal scan results and orphan cleanup to unlinked records", async () => {
    const policy = { tenantId: "tenant-1", retentionDays: 30 };
    mocks.policyFind.mockReturnValue({ select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue([policy]) });
    await maintainMessagingAttachments({ now: new Date("2026-12-01T00:00:00Z") });

    const filters = mocks.attachmentFind.mock.calls.map(([filter]) => filter);
    expect(filters[0]).toMatchObject({ tenantId: "tenant-1", scanStatus: { $in: ["clean", "rejected"] } });
    expect(filters[1]).toMatchObject({ status: "active", messageId: null });
  });
});
