import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  claim: vi.fn(), outboxFind: vi.fn(), outboxUpdate: vi.fn(),
  conversationFind: vi.fn(), messageFind: vi.fn(), membersFind: vi.fn(),
  userFind: vi.fn(), receiptUpdate: vi.fn(), enqueue: vi.fn(),
  authorize: vi.fn(), transaction: vi.fn(),
}));
vi.mock("mongoose", () => ({ default: { isValidObjectId: vi.fn(() => true), startSession: vi.fn(async () => ({
  withTransaction: mocks.transaction,
  endSession: vi.fn(),
})) } }));
vi.mock("../models/MessageEventOutbox.js", () => ({ default: {
  findOneAndUpdate: mocks.claim, findOne: mocks.outboxFind, updateOne: mocks.outboxUpdate,
} }));
vi.mock("../models/Conversation.js", () => ({ default: { findOne: mocks.conversationFind } }));
vi.mock("../models/Message.js", () => ({ default: { findOne: mocks.messageFind } }));
vi.mock("../models/ConversationMember.js", () => ({ default: { find: mocks.membersFind } }));
vi.mock("../models/User.js", () => ({ default: { findOne: mocks.userFind } }));
vi.mock("../models/MessageReceipt.js", () => ({ default: { updateMany: mocks.receiptUpdate } }));
vi.mock("../services/notificationEnqueueService.js", () => ({
  enqueueMessageReceivedNotifications: mocks.enqueue,
}));
vi.mock("../services/messagingAuthorizationService.js", () => ({
  authorizeConversationMember: mocks.authorize,
}));
vi.mock("../services/workerHealth.js", () => ({
  markWorkerStarted: vi.fn(), markWorkerHeartbeat: vi.fn(),
  markWorkerCycleStarted: vi.fn(), markWorkerCycleSucceeded: vi.fn(),
  markWorkerCycleFailed: vi.fn(), markWorkerStopped: vi.fn(),
}));

import { processPendingMessageEvents } from "../services/messagingEventOutboxService.js";

const id = (n) => String(n).repeat(24);
const event = {
  _id: id("a"), tenantId: id("b"), eventId: "message-event-1",
  eventType: "message.created", conversationId: id("c"), messageId: id("d"),
  payload: { recipientUserIds: [id("e")] }, attempts: 1, processingToken: "claim-token",
};
const chain = (value) => ({
  session: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  lean: vi.fn().mockResolvedValue(value),
});

describe("messaging event outbox worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.claim.mockReturnValue({ select: () => ({ lean: vi.fn().mockResolvedValue(event) }) });
    mocks.outboxFind.mockReturnValue(chain(event));
    mocks.conversationFind.mockReturnValue(chain({ _id: event.conversationId, tenantId: event.tenantId, status: "open", type: "parent_teacher" }));
    mocks.messageFind.mockReturnValue(chain({ _id: event.messageId, tenantId: event.tenantId, conversationId: event.conversationId, senderUserId: id("f"), body: "Hello", status: "active" }));
    mocks.membersFind.mockReturnValue(chain([{ userId: id("e"), roleAtJoin: "parent", status: "active" }]));
    mocks.userFind.mockReturnValue(chain({ firstName: "Teacher", lastName: "One" }));
    mocks.authorize.mockResolvedValue(true);
    mocks.enqueue.mockResolvedValue({ recipientCount: 1, queuedCount: 1 });
    mocks.receiptUpdate.mockResolvedValue({ modifiedCount: 1 });
    mocks.outboxUpdate.mockResolvedValue({ matchedCount: 1 });
    mocks.transaction.mockImplementation(async (callback) => callback());
  });

  it("claims a message event, revalidates recipients and commits notification, receipt and acknowledgement", async () => {
    const result = await processPendingMessageEvents({ batchSize: 1 });

    expect(mocks.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: { $in: ["message.created", "message.edited", "message.deleted", "member.added", "member.removed", "conversation.closed"] },
        $or: expect.arrayContaining([
          expect.objectContaining({ status: "pending", attempts: expect.objectContaining({ $lt: 8 }), nextAttemptAt: expect.any(Object) }),
          expect.objectContaining({ status: "processing", attempts: expect.objectContaining({ $lte: 8 }), processingStartedAt: expect.any(Object) }),
        ]),
      }),
      expect.objectContaining({
        $set: expect.objectContaining({ status: "processing", processingToken: expect.any(String) }),
        $inc: { attempts: 1 },
      }),
      expect.objectContaining({ returnDocument: "after", sort: expect.objectContaining({ createdAt: 1 }) }),
    );
    expect(mocks.authorize).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: event.tenantId, userId: id("e"), role: "parent",
    }));
    expect(mocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: event.tenantId, conversationId: event.conversationId,
      messageId: event.messageId, title: "New message from Teacher One", body: "Hello",
    }));
    expect(mocks.receiptUpdate).toHaveBeenCalled();
    expect(mocks.outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
      expect.objectContaining({ $set: expect.objectContaining({ status: "delivered" }) }),
      { session: expect.any(Object) },
    );
    expect(result).toEqual({ processed: 1, skipped: false });
  });

  it("does not report delivery when the fenced acknowledgement no longer matches", async () => {
    mocks.outboxUpdate.mockResolvedValueOnce({ matchedCount: 0 });
    const result = await processPendingMessageEvents({ batchSize: 1 });

    expect(mocks.enqueue).toHaveBeenCalled();
    expect(mocks.outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
      expect.objectContaining({ $set: expect.objectContaining({ status: "delivered" }) }),
      { session: expect.any(Object) },
    );
    expect(result).toEqual({ processed: 0, skipped: false });
    expect(mocks.outboxUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
      expect.objectContaining({ $set: expect.objectContaining({ status: "pending", lastError: expect.any(String) }) }),
    );
  });

  it("does not apply side effects when the claimed lease token is no longer current", async () => {
    mocks.outboxFind.mockReturnValue(chain(null));
    const result = await processPendingMessageEvents({ batchSize: 1 });
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.receiptUpdate).not.toHaveBeenCalled();
    expect(result).toEqual({ processed: 0, skipped: false });
  });

  it("retries a transient transaction failure using the current claim token", async () => {
    mocks.conversationFind.mockReturnValue({
      session: vi.fn().mockReturnThis(),
      lean: vi.fn().mockRejectedValue(new Error("temporary database failure")),
    });
    const result = await processPendingMessageEvents({ batchSize: 1 });
    expect(mocks.outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
      expect.objectContaining({ $set: expect.objectContaining({ status: "pending", nextAttemptAt: expect.any(Date) }) }),
    );
    expect(result).toEqual({ processed: 0, skipped: false });
  });

  it.each(["message.edited", "message.deleted"])(
    "consumes %s without creating duplicate received notifications",
    async (eventType) => {
      const lifecycleEvent = { ...event, eventType };
      mocks.claim.mockReturnValue({ select: () => ({ lean: vi.fn().mockResolvedValue(lifecycleEvent) }) });
      const result = await processPendingMessageEvents({ batchSize: 1 });

      expect(mocks.enqueue).not.toHaveBeenCalled();
      expect(mocks.receiptUpdate).not.toHaveBeenCalled();
      expect(mocks.outboxUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
        expect.objectContaining({ $set: expect.objectContaining({ status: "delivered" }) }),
        { session: expect.any(Object) },
      );
      expect(result).toEqual({ processed: 1, skipped: false });
    },
  );

  it.each(["member.added", "member.removed", "conversation.closed"])(
    "consumes %s as a lifecycle event without requiring a message source or creating notifications",
    async (eventType) => {
      const lifecycleEvent = { ...event, eventType, messageId: null };
      mocks.claim.mockReturnValue({ select: () => ({ lean: vi.fn().mockResolvedValue(lifecycleEvent) }) });
      const result = await processPendingMessageEvents({ batchSize: 1 });

      expect(mocks.messageFind).not.toHaveBeenCalled();
      expect(mocks.enqueue).not.toHaveBeenCalled();
      expect(mocks.receiptUpdate).not.toHaveBeenCalled();
      expect(mocks.outboxUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
        expect.objectContaining({ $set: expect.objectContaining({ status: "delivered" }) }),
        { session: expect.any(Object) },
      );
      expect(result).toEqual({ processed: 1, skipped: false });
    },
  );

  it("marks an outbox event failed immediately when its conversation source is missing", async () => {
    mocks.conversationFind.mockReturnValue(chain(null));
    const result = await processPendingMessageEvents({ batchSize: 1 });

    expect(mocks.messageFind).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
      expect.objectContaining({
        $set: expect.objectContaining({ status: "failed", lastError: expect.stringContaining("Conversation") }),
      }),
      { session: expect.any(Object) },
    );
    expect(result).toEqual({ processed: 1, skipped: false });
  });

  it("marks an outbox event failed immediately when its transactionally-created source is missing", async () => {
    mocks.messageFind.mockReturnValue(chain(null));
    const result = await processPendingMessageEvents({ batchSize: 1 });

    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: event._id, status: "processing", processingToken: expect.any(String) }),
      expect.objectContaining({
        $set: expect.objectContaining({ status: "failed", lastError: expect.any(String) }),
      }),
      { session: expect.any(Object) },
    );
    expect(result).toEqual({ processed: 1, skipped: false });
  });
});
