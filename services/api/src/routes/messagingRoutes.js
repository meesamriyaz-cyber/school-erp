import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import {
  listMessagingContacts, listConversations, createConversation,
  listConversationMessages, sendConversationMessage, markConversationRead,
  closeConversation, listMessagingOversight,
} from "../controllers/messagingController.js";
import {
  listUnifiedMessagingContacts, createUnifiedConversation, listUnifiedConversations, listUnifiedInvitations,
  listUnifiedMessages, sendUnifiedMessage, editUnifiedMessage,
  deleteUnifiedMessage, markUnifiedConversationRead, createUnifiedGroup,
  inviteUnifiedGroupMember, respondUnifiedGroupInvitation,
  changeUnifiedGroupMembership, changeUnifiedGroupStatus, listUnifiedGroupMembers,
} from "../controllers/unifiedMessagingController.js";

import { getMessagingPolicy, getMyMessagingAttachmentPermission, updateMessagingAttachmentPolicy, updateClassGroupMessagingPolicy } from "../controllers/messagingPolicyController.js";
import express from "express";
import { uploadMessagingAttachment, downloadMessagingAttachment, deleteMessagingAttachment, getMessagingAttachmentStatus, getMessagingAttachmentScannerStatus } from "../controllers/messagingAttachmentController.js";

const router = Router();
router.use(authenticate, requireActiveTenant);

const schoolMessagingRoles = [
  "school_admin", "principal", "teacher", "accountant", "librarian",
  "transport_manager", "student", "parent",
];

// Attachment uploads are raw binary; express.json does not consume this content type.
router.post("/unified/conversations/:conversationId/attachments", authorizeRoles(...schoolMessagingRoles), express.raw({ type: "application/octet-stream", limit: "10mb" }), uploadMessagingAttachment);
router.get("/unified/conversations/:conversationId/attachments/:attachmentId/status", authorizeRoles(...schoolMessagingRoles), getMessagingAttachmentStatus);
router.get("/unified/attachments/scanner-status", authorizeRoles(...schoolMessagingRoles), getMessagingAttachmentScannerStatus);
router.get("/unified/conversations/:conversationId/attachments/:attachmentId", authorizeRoles(...schoolMessagingRoles), downloadMessagingAttachment);
router.delete("/unified/conversations/:conversationId/attachments/:attachmentId", authorizeRoles(...schoolMessagingRoles), deleteMessagingAttachment);

// School administrators exclusively manage tenant attachment policy.
router.get("/unified/policy/attachments/me", authorizeRoles(...schoolMessagingRoles), getMyMessagingAttachmentPermission);
router.get("/unified/policy", authorizeRoles("school_admin"), getMessagingPolicy);
router.patch("/unified/policy/attachments", authorizeRoles("school_admin"), updateMessagingAttachmentPolicy);
router.patch("/unified/policy/class-groups", authorizeRoles("school_admin"), updateClassGroupMessagingPolicy);

// Unified membership-based messaging. Legacy routes below remain unchanged
// until all workspaces have completed the API cutover.
router.get("/unified/contacts", authorizeRoles(...schoolMessagingRoles), listUnifiedMessagingContacts);
router.get("/unified/invitations", authorizeRoles(...schoolMessagingRoles), listUnifiedInvitations);
router.get("/unified/conversations", authorizeRoles(...schoolMessagingRoles), listUnifiedConversations);
router.post("/unified/conversations", authorizeRoles(...schoolMessagingRoles), createUnifiedConversation);
router.get("/unified/conversations/:conversationId/messages", authorizeRoles(...schoolMessagingRoles), listUnifiedMessages);
router.post("/unified/conversations/:conversationId/messages", authorizeRoles(...schoolMessagingRoles), sendUnifiedMessage);
router.patch("/unified/conversations/:conversationId/messages/:messageId", authorizeRoles(...schoolMessagingRoles), editUnifiedMessage);
router.delete("/unified/conversations/:conversationId/messages/:messageId", authorizeRoles(...schoolMessagingRoles), deleteUnifiedMessage);
router.patch("/unified/conversations/:conversationId/read", authorizeRoles(...schoolMessagingRoles), markUnifiedConversationRead);
router.get("/unified/groups/:conversationId/members", authorizeRoles(...schoolMessagingRoles), listUnifiedGroupMembers);
router.post("/unified/groups", authorizeRoles(...schoolMessagingRoles), createUnifiedGroup);
router.post("/unified/groups/:conversationId/invitations", authorizeRoles(...schoolMessagingRoles), inviteUnifiedGroupMember);
router.patch("/unified/groups/:conversationId/invitation", authorizeRoles(...schoolMessagingRoles), respondUnifiedGroupInvitation);
router.patch("/unified/groups/:conversationId/members", authorizeRoles(...schoolMessagingRoles), changeUnifiedGroupMembership);
router.patch("/unified/groups/:conversationId/status", authorizeRoles(...schoolMessagingRoles), changeUnifiedGroupStatus);


router.get("/contacts", authorizeRoles("parent", "teacher"), listMessagingContacts);
router.get("/conversations", authorizeRoles("parent", "teacher"), listConversations);
router.post("/conversations", authorizeRoles("parent"), createConversation);
router.get("/conversations/:conversationId/messages", authorizeRoles("parent", "teacher"), listConversationMessages);
router.post("/conversations/:conversationId/messages", authorizeRoles("parent", "teacher"), sendConversationMessage);
router.patch("/conversations/:conversationId/read", authorizeRoles("parent", "teacher"), markConversationRead);
router.patch("/conversations/:conversationId/close", authorizeRoles("parent", "teacher"), closeConversation);
router.get("/oversight", authorizeRoles("school_admin", "principal"), listMessagingOversight);
export default router;
