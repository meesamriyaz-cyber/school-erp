import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  find: vi.fn(), updateOne: vi.fn(), auditCreate: vi.fn(),
  readPrivateAttachment: vi.fn(), scanBufferWithClamAV: vi.fn(),
  withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn(),
}));
vi.mock("../models/MessageAttachment.js", () => ({ default: { find: mocks.find, updateOne: mocks.updateOne } }));
vi.mock("../models/MessagingAuditLog.js", () => ({ default: { create: mocks.auditCreate } }));
vi.mock("../services/messagingAttachmentStorage.js", () => ({
  readPrivateAttachment: mocks.readPrivateAttachment,
  deletePrivateAttachment: vi.fn(),
}));
vi.mock("../services/messagingAttachmentScanner.js", () => ({ scanBufferWithClamAV: mocks.scanBufferWithClamAV }));
vi.mock("mongoose", () => ({ default: { startSession: vi.fn(async () => ({ withTransaction: mocks.withTransaction, endSession: mocks.endSession })) } }));

import { processPendingAttachmentScans } from "../services/messagingAttachmentService.js";

const attachment = (id, scanStatus = "pending") => ({
  _id: id, tenantId: "tenant-1", conversationId: "conversation-1",
  uploadedBy: "teacher-1", storageKey: `tenant-1/${id}`, scanStatus,
});

describe("attachment scan recovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.find.mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([]),
    });
    mocks.updateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.auditCreate.mockResolvedValue({});
    mocks.readPrivateAttachment.mockResolvedValue(Buffer.from("%PDF-1.7"));
    mocks.scanBufferWithClamAV.mockResolvedValue({ clean: true });
  });

  it("continues scanning later attachments when one file cannot be read or scanned", async () => {
    const first = attachment("bad-file");
    const second = attachment("good-file");
    mocks.find.mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([first, second]),
    });
    mocks.readPrivateAttachment
      .mockRejectedValueOnce(new Error("storage temporarily unavailable"))
      .mockResolvedValueOnce(Buffer.from("%PDF-1.7"));

    const result = await processPendingAttachmentScans({ batchSize: 10 });

    expect(result).toMatchObject({ processed: 1, failed: 1 });
    expect(mocks.scanBufferWithClamAV).toHaveBeenCalledTimes(1);
    expect(mocks.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "bad-file", scanStatus: "scanning" }),
      { $set: { scanStatus: "pending", scanningAt: null } },
    );
    expect(mocks.auditCreate).toHaveBeenCalledWith([
      expect.objectContaining({ newValue: "clean", action: "attachment.scanned" }),
    ], expect.any(Object));
  });

  it("reclaims stale scanning records after an API restart", async () => {
    const stale = attachment("stale-file", "scanning");
    mocks.find.mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([stale]),
    });

    const result = await processPendingAttachmentScans({ batchSize: 1 });

    expect(result.processed).toBe(1);
    expect(mocks.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "stale-file",
        $or: expect.arrayContaining([
          expect.objectContaining({ scanStatus: "scanning", scanningAt: expect.any(Object) }),
        ]),
      }),
      { $set: { scanStatus: "scanning", scanningAt: expect.any(Date) } },
    );
  });
});
