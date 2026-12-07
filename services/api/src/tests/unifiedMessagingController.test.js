import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  conversationAggregate: vi.fn(), conversationFindOne: vi.fn(), messageFind: vi.fn(), studentFind: vi.fn(), memberFind: vi.fn(),
  authorize: vi.fn(), getPolicy: vi.fn(), resolveRecipients: vi.fn(), resolveAssignedGroups: vi.fn(), createDirect: vi.fn(),
  sendMessage: vi.fn(), editMessage: vi.fn(), deleteMessage: vi.fn(), markRead: vi.fn(),
}));
vi.mock("mongoose", () => ({ default: { isValidObjectId: vi.fn((value) => /^[a-f0-9]{24}$/i.test(String(value))), Types: { ObjectId: class ObjectId { constructor(value) { return String(value); } } } } }));
vi.mock("../models/Conversation.js", () => ({ default: { aggregate: mocks.conversationAggregate, findOne: mocks.conversationFindOne } }));
vi.mock("../models/ConversationMember.js", () => ({ default: { find: mocks.memberFind } }));
vi.mock("../models/MessageEventOutbox.js", () => ({ default: {} }));
vi.mock("../models/MessagingAuditLog.js", () => ({ default: {} }));
vi.mock("../models/User.js", () => ({ default: {} }));
vi.mock("../models/Staff.js", () => ({ default: {} }));
vi.mock("../models/Student.js", () => ({ default: { find: mocks.studentFind } }));
vi.mock("../models/Enrollment.js", () => ({ default: {} }));
vi.mock("../models/TeacherAssignment.js", () => ({ default: {} }));
vi.mock("../models/SchoolClass.js", () => ({ default: {} }));

vi.mock("../models/Message.js", () => ({ default: { find: mocks.messageFind } }));
vi.mock("../services/messagingAuthorizationService.js", () => ({ authorizeConversationMember: mocks.authorize, getConversationPolicy: mocks.getPolicy }));
vi.mock("../services/messagingRecipientService.js", () => ({ resolveMessagingRecipients: mocks.resolveRecipients, resolveTeacherAssignedStudentGroups: mocks.resolveAssignedGroups }));
vi.mock("../services/messagingConversationCreationService.js", () => ({ createDirectConversation: mocks.createDirect }));
vi.mock("../services/messagingMessageService.js", () => ({ sendConversationMessage: mocks.sendMessage }));
vi.mock("../services/messagingMessageLifecycleService.js", () => ({
  editConversationMessage: mocks.editMessage, deleteConversationMessage: mocks.deleteMessage,
  markConversationMessagesRead: mocks.markRead,
}));

import { listUnifiedMessagingContacts, listUnifiedConversations, listUnifiedMessages, sendUnifiedMessage, listUnifiedInvitations } from "../controllers/unifiedMessagingController.js";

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


  it("returns teacher assigned class groups separately from private messaging contacts", async () => {
    mocks.resolveRecipients.mockResolvedValue([{ userId: id("a"), role: "parent", studentIds: [id("b")] }]);
    mocks.studentFind.mockReturnValue(query([{ _id: id("b"), firstName: "Amina", lastName: "Khan" }]));
    const assignedStudentGroups = [{
      classId: id("c"), className: "Class 6", sectionId: id("d"), sectionName: "A",
      students: [{ _id: id("b"), firstName: "Amina", lastName: "Khan" }],
    }];
    mocks.resolveAssignedGroups.mockResolvedValue(assignedStudentGroups);
    mocks.getPolicy.mockResolvedValue({ classGroupMessagingEnabled: true });
    const res = response();
    await listUnifiedMessagingContacts({ tenantId, auth: { userId, role: "teacher" } }, res, vi.fn());
    expect(res.statusCode).toBe(200);
    expect(res.payload.data[0].students).toEqual([{ _id: id("b"), firstName: "Amina", lastName: "Khan" }]);
    expect(res.payload.assignedStudentGroups).toEqual(assignedStudentGroups);
    expect(res.payload.classGroupMessagingEnabled).toBe(true);
    expect(mocks.resolveAssignedGroups).toHaveBeenCalledWith({ tenantId, userId, role: "teacher" });
  });

  it("lists only the current user's pending open-group invitations", async () => {
    const rows = [{ conversationId: { _id: id("a"), status: "open" }, roleAtJoin: "teacher" }];
    const chain = {
      select: vi.fn().mockReturnThis(), sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), populate: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(rows),
    };
    mocks.memberFind.mockReturnValue(chain);
    const res = response();
    await listUnifiedInvitations({ tenantId, auth: { userId, role: "teacher" } }, res, vi.fn());
    expect(res.statusCode).toBe(200);
    expect(res.payload.data).toEqual(rows);
    expect(mocks.memberFind).toHaveBeenCalledWith({
      tenantId, userId, roleAtJoin: "teacher", status: "invited",
    });
  });

  it("passes attachment IDs through to the message service", async () => {
    const conversationId = id("c");
    const attachmentIds = [id("a"), id("b")];
    mocks.sendMessage.mockResolvedValue({ created: true, message: { _id: id("d") } });
    const res = response();
    await sendUnifiedMessage({
      tenantId, auth: { userId, role: "teacher" }, params: { conversationId },
      body: { body: "Please see attached", attachmentIds },
    }, res, vi.fn());
    expect(res.statusCode).toBe(201);
    expect(mocks.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      tenantId, senderUserId: userId, senderRole: "teacher",
      conversationId, body: "Please see attached", attachmentIds,
    }));
  });

  it("uses a bounded aggregation and returns an authorized cursor-paginated inbox", async () => {
    const conversations = Array.from({ length: 51 }, (_, index) => ({
      _id: (index + 1).toString(16).padStart(24, "0"),
      tenantId,
      lastMessageAt: new Date(2026, 0, 1, 0, 0, 100 - index),
      updatedAt: new Date(2026, 0, 1, 0, 0, 100 - index),
      membership: [{ conversationId: (index + 1).toString(16).padStart(24, "0"), lastReadAt: null }],
    }));
    mocks.conversationAggregate.mockResolvedValue(conversations);
    mocks.authorize.mockResolvedValue(true);

    const res = response();
    await listUnifiedConversations({ tenantId, auth: { userId, role: "teacher" }, query: {} }, res, vi.fn());

    expect(res.statusCode).toBe(200);
    expect(res.payload.data).toHaveLength(50);
    expect(res.payload.hasMore).toBe(true);
    expect(typeof res.payload.nextCursor).toBe("string");
    const pipeline = mocks.conversationAggregate.mock.calls[0][0];
    expect(pipeline.some((stage) => stage.$lookup?.from === "conversationmembers")).toBe(true);
    expect(pipeline[2]).toEqual({ $limit: 251 });
    expect(pipeline[1]).toEqual({ $sort: { lastMessageAt: -1, updatedAt: -1, _id: -1 } });
    expect(pipeline[3].$lookup.from).toBe("conversationmembers");
    expect(pipeline[3].$lookup.pipeline[1].$project.userId).toBe(1);
    expect(pipeline[3].$lookup.let).toEqual({ conversationId: "$_id", tenant: "$tenantId" });
    expect(pipeline[3].$lookup.pipeline[0].$match.$expr.$and).toContainEqual({ $eq: ["$conversationId", "$$conversationId"] });
    expect(pipeline[3].$lookup.pipeline[0].$match.$expr.$and).toContainEqual({ $eq: ["$tenantId", "$$tenant"] });
    expect(pipeline[4].$lookup.pipeline[0].$match.$expr.$and).toContainEqual({ $eq: ["$conversationId", "$$conversationId"] });
    expect(pipeline[4].$lookup.pipeline[0].$match.$expr.$and).toContainEqual({ $eq: ["$tenantId", "$$tenant"] });
    expect(pipeline[5].$lookup.pipeline[0].$match.$expr.$and).toContainEqual({ $eq: ["$_id", "$$counterpartUserId"] });
    expect(pipeline[5].$lookup.pipeline[0].$match.$expr.$and).toContainEqual({ $eq: ["$tenantId", "$$tenant"] });
    expect(mocks.authorize).toHaveBeenCalledTimes(50);
  });

  it("advances the cursor across a bounded window of stale memberships", async () => {
    const candidates = Array.from({ length: 251 }, (_, index) => ({
      _id: (index + 1).toString(16).padStart(24, "0"),
      tenantId,
      lastMessageAt: new Date(2026, 0, 1, 0, 0, 1000 - index),
      updatedAt: new Date(2026, 0, 1, 0, 0, 1000 - index),
      membership: [],
    }));
    mocks.conversationAggregate.mockResolvedValue(candidates);
    const res = response();
    await listUnifiedConversations({ tenantId, auth: { userId, role: "teacher" }, query: {} }, res, vi.fn());

    expect(res.payload.data).toEqual([]);
    expect(res.payload.hasMore).toBe(true);
    expect(res.payload.nextCursor).toBeTruthy();
    expect(mocks.authorize).not.toHaveBeenCalled();
  });

  it("rejects malformed inbox cursors before querying", async () => {
    const res = response();
    await listUnifiedConversations({
      tenantId, auth: { userId, role: "teacher" }, query: { cursor: "not-a-valid-cursor" },
    }, res, vi.fn());
    expect(res.statusCode).toBe(400);
    expect(mocks.conversationAggregate).not.toHaveBeenCalled();
  });

  it("applies a decoded compound cursor to preserve deterministic inbox ordering", async () => {
    const cursor = Buffer.from(JSON.stringify({
      lastMessageAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:01:00.000Z",
      id: id("d"),
    })).toString("base64url");
    mocks.conversationAggregate.mockResolvedValue([]);
    const res = response();
    await listUnifiedConversations({
      tenantId, auth: { userId, role: "teacher" }, query: { cursor },
    }, res, vi.fn());
    const pipeline = mocks.conversationAggregate.mock.calls[0][0];
    expect(pipeline.some((stage) => stage.$match?.$or?.some((clause) => clause.lastMessageAt?.$lt))).toBe(true);
    expect(res.payload).toMatchObject({ data: [], hasMore: false, nextCursor: null });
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
