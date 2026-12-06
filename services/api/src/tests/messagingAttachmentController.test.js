import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isValidObjectId: vi.fn(() => true),
  conversationFindOne: vi.fn(),
  attachmentFindOne: vi.fn(),
  messageFindOne: vi.fn(),
  authorize: vi.fn(),
  readPrivateAttachment: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("mongoose", () => ({ default: { isValidObjectId: mocks.isValidObjectId } }));
vi.mock("../models/Conversation.js", () => ({ default: { findOne: mocks.conversationFindOne } }));
vi.mock("../models/MessageAttachment.js", () => ({ default: { findOne: mocks.attachmentFindOne } }));
vi.mock("../models/Message.js", () => ({ default: { findOne: mocks.messageFindOne } }));
vi.mock("../models/MessagingAuditLog.js", () => ({ default: { create: mocks.auditCreate } }));
vi.mock("../services/messagingAuthorizationService.js", () => ({
  authorizeConversationMember: mocks.authorize,
  getConversationPolicy: vi.fn(),
}));
vi.mock("../services/messagingPolicyService.js", () => ({ assertTenantMessagingPolicy: vi.fn() }));
vi.mock("../services/messagingAttachmentStorage.js", () => ({
  createOpaqueStorageKey: vi.fn(),
  storePrivateAttachment: vi.fn(),
  readPrivateAttachment: mocks.readPrivateAttachment,
  deletePrivateAttachment: vi.fn(),
}));
vi.mock("../services/messagingAttachmentService.js", () => ({
  inspectAttachment: vi.fn(),
  removeUnlinkedAttachment: vi.fn(),
}));
vi.mock("../services/messagingAttachmentPolicyService.js", () => ({
  canRoleUploadMessagingAttachments: vi.fn(),
}));

import { downloadMessagingAttachment } from "../controllers/messagingAttachmentController.js";

const conversation = { _id: "conversation-1", tenantId: "tenant-1", type: "staff_direct", status: "open" };
const makeQuery = (value) => ({
  lean: vi.fn().mockResolvedValue(value),
  select: vi.fn().mockReturnThis(),
});
function makeResponse() {
  const response = { statusCode: 200, body: null, headers: {} };
  response.status = vi.fn((code) => { response.statusCode = code; return response; });
  response.json = vi.fn((body) => { response.body = body; return response; });
  response.set = vi.fn((headers) => { response.headers = headers; return response; });
  response.send = vi.fn((body) => { response.body = body; return response; });
  return response;
}
const request = (userId) => ({
  params: { conversationId: "conversation-1", attachmentId: "attachment-1" },
  tenantId: "tenant-1",
  auth: { userId, role: "teacher" },
});

describe("messaging attachment download authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isValidObjectId.mockReturnValue(true);
    mocks.conversationFindOne.mockReturnValue(makeQuery(conversation));
    mocks.authorize.mockResolvedValue(true);
    mocks.auditCreate.mockResolvedValue({});
    mocks.readPrivateAttachment.mockResolvedValue(Buffer.from("%PDF-1.7"));
  });

  it("allows the uploader to download their own clean, unlinked staged attachment", async () => {
    mocks.attachmentFindOne.mockReturnValue(makeQuery({
      _id: "attachment-1", uploadedBy: "teacher-1", messageId: null,
      mimeType: "application/pdf", storageKey: "private-key",
    }));
    const response = makeResponse();
    await downloadMessagingAttachment(request("teacher-1"), response, vi.fn());
    expect(response.statusCode).toBe(200);
    expect(mocks.readPrivateAttachment).toHaveBeenCalledWith("private-key");
  });

  it("does not disclose an unlinked staged attachment to another conversation member", async () => {
    mocks.attachmentFindOne.mockReturnValue(makeQuery({
      _id: "attachment-1", uploadedBy: "teacher-1", messageId: null,
      mimeType: "application/pdf", storageKey: "private-key",
    }));
    const response = makeResponse();
    const next = vi.fn();
    await downloadMessagingAttachment(request("teacher-2"), response, next);
    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ success: false, message: "Attachment not found" });
    expect(mocks.readPrivateAttachment).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("continues to require an active linked message before downloading a sent attachment", async () => {
    mocks.attachmentFindOne.mockReturnValue(makeQuery({
      _id: "attachment-1", uploadedBy: "teacher-1", messageId: "message-1",
      mimeType: "application/pdf", storageKey: "private-key",
    }));
    mocks.messageFindOne.mockReturnValue(makeQuery(null));
    const response = makeResponse();
    await downloadMessagingAttachment(request("teacher-2"), response, vi.fn());
    expect(response.statusCode).toBe(404);
    expect(mocks.readPrivateAttachment).not.toHaveBeenCalled();
  });
});
