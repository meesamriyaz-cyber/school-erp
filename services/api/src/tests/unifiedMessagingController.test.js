import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  membershipFind: vi.fn(), conversationFind: vi.fn(), conversationFindOne: vi.fn(), messageFind: vi.fn(),
  authorize: vi.fn(), resolveRecipients: vi.fn(), createDirect: vi.fn(),
  sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), markRead: vi.fn(),
}));
vi.mock("mongoose", () => ({ default: { isValidObjectId: vi.fn((value) => /^[a-f0-9]{24}$/i.test(String(value))) } }));
vi.mock("../models/Conversation.js", () => ({ default: { find: mocks.conversationFind, findOne: mocks.conversationFindOne } }));
vi.mock("../models/ConversationMember.js", () => ({ default: { find: mocks.membershipFind } }));
vi.mock("../models/Message.js", () => ({ default: { find: mocks.messageFind } }));
vi.mock("../services/messagingAuthorizationService.js", () => ({ authorizeConversationMember: mocks.authorize }));
vi.mock("../services/messagingRecipientService.js", () => ({ resolveMessagingRecipients: mocks.resolveRecipients }));
vi.mock("../services/messagingConversationCreationService.js", () => ({ createDirectConversation: mocks.createDirect }));
vi.mock("../services/messagingMessageService.js", () => ({ sendConversationMessage: mocks.sendMessage }));
vi.mock("../services/messagingMessageLifecycleService.js", () => ({
  editConversationMessage: mocks.editMessage, deleteConversationMessage: mocks.deleteMessage,
  markConversationMessagesRead: mocks.markRead,
}));

import { listUnifiedConversations, listUnifiedMessages } from "../controllers/unifiedMessagingController.js";

const tenantId = "507f191e810c19729de860ea";
const userId = "507f1f77bcf86cd799439011";
const id = (n) => String(n).repeat(24);
const query = (value) => ({
  select: vi.fn().mockReturnThis(), sort: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(value),
});
const response = () => ({
  statusCode: 200, payload: null,
  status(code) { this.statusCode = code; return this; },
  json(payload) { this.payload = payload; return this; },
});

describe("unified messaging controller query contracts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("authorizes inbox conversations before applying the response limit", async () => {
    const memberships = Array.from({ length: 201 }, (_, index) => ({
      conversationId: id((index + 1).toString(16).slice(-1) || "a"),
      lastReadAt: null,
    }));
    // Use unique, valid IDs without relying on the index to be a hex digit.
    memberships.forEach((membership, index) => { membership.conversationId = (index + 1).toString(16).padStart(24, "0"); });
    const conversations = memberships.map((membership) => ({
      _id: membership.conversationId, tenantId, lastMessageAt: new Date(2026, 0, 1, 0, 0, 201 - Number.parseInt(membership.conversationId, 16)),
    }));
    mocks.membershipFind.mockReturnValue(query(memberships));
    mocks.conversationFind.mockReturnValue(query(conversations));
    mocks.authorize.mockImplementation(async ({ conversation }) => conversation._id === memberships[200].conversationId);

    const res = response();
    await listUnifiedConversations({ tenantId, auth: { userId, role: "teacher" } }, res, vi.fn());

    expect(res.statusCode).toBe(200);
    expect(res.payload.data).toHaveLength(1);
    expect(res.payload.data[0]._id).toBe(memberships[200].conversationId);
    expect(mocks.conversationFind.mock.results[0].value.limit).not.toHaveBeenCalled();
  });

  it("uses a compound timestamp and message-id cursor for stable message pagination", async () => {
    const conversationId = id("c");
    const beforeId = id("d");
    const before = "2026-11-30T10:00:00.000Z";
    const messages = Array.from({ length: 100 }, (_, index) => ({
      _id: (index + 1).toString(16).padStart(24, "0"),
      createdAt: new Date(before), body: `message ${index + 1}`,
    })).reverse();
    const chain = query(messages);
    mocks.messageFind.mockReturnValue(chain);
    // The authorized conversation is read before the message query.
    const controllerModule = await import("../controllers/unifiedMessagingController.js");
    mocks.conversationFindOne.mockReturnValue({
      lean: vi.fn().mockResolvedValue({ _id: conversationId, tenantId, status: "open" }),
    });
    mocks.authorize.mockResolvedValue(true);

    const res = response();
    await controllerModule.listUnifiedMessages({
      tenantId, auth: { userId, role: "teacher" },
      params: { conversationId },
      query: { before, beforeId },
    }, res, vi.fn());

    expect(res.statusCode).toBe(200);
    expect(mocks.messageFind).toHaveBeenCalledWith(expect.objectContaining({
      $or: [
        { createdAt: { $lt: new Date(before) } },
        { createdAt: new Date(before), _id: { $lt: beforeId } },
      ],
    }));
    expect(JSON.parse(JSON.stringify(res.payload.nextCursor))).toEqual({ before: new Date(before).toISOString(), beforeId: (1).toString(16).padStart(24, "0") });
  });
});
