import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  startSession: vi.fn(), conversationFind: vi.fn(), membershipFind: vi.fn(),
  messageFind: vi.fn(), receiptUpdate: vi.fn(), authorize: vi.fn(),
  policy: vi.fn(), conversationUpdate: vi.fn(), messageUpdate: vi.fn(),
}));
vi.mock("mongoose", () => ({ default: {
  isValidObjectId: vi.fn(() => true),
  startSession: mocks.startSession,
} }));
vi.mock("../models/Conversation.js", () => ({ default: {
  findOne: mocks.conversationFind, updateOne: mocks.conversationUpdate,
} }));
vi.mock("../models/ConversationMember.js", () => ({ default: { findOne: mocks.membershipFind } }));
vi.mock("../models/Message.js", () => ({ default: {
  findOne: mocks.messageFind, updateOne: mocks.messageUpdate,
} }));
vi.mock("../models/MessageReceipt.js", () => ({ default: { updateMany: mocks.receiptUpdate } }));
vi.mock("../models/MessageAttachment.js", () => ({ default: { find: vi.fn(), updateMany: vi.fn(), updateOne: vi.fn() } }));
vi.mock("../models/MessagingAuditLog.js", () => ({ default: { create: vi.fn() } }));
vi.mock("../services/messagingAttachmentStorage.js", () => ({ deletePrivateAttachment: vi.fn() }));
vi.mock("../models/MessageEventOutbox.js", () => ({ default: { create: vi.fn() } }));
vi.mock("../services/messagingAuthorizationService.js", () => ({ authorizeConversationMember: mocks.authorize }));
vi.mock("../services/messagingPolicyService.js", () => ({ assertTenantMessagingPolicy: mocks.policy }));

import { markConversationMessagesRead } from "../services/messagingMessageLifecycleService.js";

const tenantId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const conversationId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const userId = "cccccccccccccccccccccccc";
const lastMessageId = "dddddddddddddddddddddddd";
const makeQuery = (value) => ({
  session: vi.fn().mockReturnThis(),
  sort: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  lean: vi.fn().mockResolvedValue(value),
});
describe("unified messaging read-state authority", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const session = { withTransaction: vi.fn(async (callback) => callback()), endSession: vi.fn() };
    mocks.startSession.mockResolvedValue(session);
    mocks.conversationFind.mockReturnValue(makeQuery({ _id: conversationId, tenantId, status: "open" }));
    mocks.authorize.mockResolvedValue(true);
    mocks.membershipFind.mockReturnValue({
      session: vi.fn().mockReturnThis(),
      save: vi.fn().mockResolvedValue(undefined),
      lastReadMessageId: null,
      lastReadAt: null,
    });
    mocks.messageFind.mockReturnValue(makeQuery({ _id: lastMessageId }));
    mocks.receiptUpdate.mockResolvedValue({ modifiedCount: 2 });
  });

  it("updates per-recipient receipts and membership marker without mutating legacy read fields or counters", async () => {
    const result = await markConversationMessagesRead({
      tenantId, conversationId, userId, role: "parent",
    });

    expect(mocks.receiptUpdate).toHaveBeenCalledWith(
      { tenantId, conversationId, userId, readAt: null },
      { $set: { readAt: expect.any(Date) } },
      { session: expect.any(Object) },
    );
    const membership = mocks.membershipFind.mock.results[0].value;
    expect(membership.lastReadMessageId).toBe(lastMessageId);
    expect(membership.lastReadAt).toBeInstanceOf(Date);
    expect(membership.save).toHaveBeenCalledWith({ session: expect.any(Object) });
    expect(mocks.messageUpdate).not.toHaveBeenCalled();
    expect(mocks.conversationUpdate).not.toHaveBeenCalled();
    expect(result).toMatchObject({ read: true, updatedReceipts: 2, lastReadMessageId: lastMessageId });
  });

  it("requires an active membership before changing receipts", async () => {
    mocks.membershipFind.mockReturnValue({ session: vi.fn().mockResolvedValue(null) });
    await expect(markConversationMessagesRead({
      tenantId, conversationId, userId, role: "parent",
    })).rejects.toMatchObject({ code: "MESSAGING_FORBIDDEN" });
    expect(mocks.receiptUpdate).not.toHaveBeenCalled();
  });
});
