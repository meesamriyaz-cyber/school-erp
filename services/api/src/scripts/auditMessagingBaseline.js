import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import Notification from "../models/Notification.js";
import ConversationMember from "../models/ConversationMember.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import env from "../config/env.js";

const SAMPLE_LIMIT = 100;
const id = (value) => value == null ? null : String(value);
const addSample = (bucket, item) => {
  if (bucket.length < SAMPLE_LIMIT) bucket.push(item);
};
const increment = (map, key, amount = 1) => map.set(key, (map.get(key) || 0) + amount);
const sortedCounts = (map) => Object.fromEntries([...map.entries()].sort(([a], [b]) => String(a).localeCompare(String(b))));

async function run() {
  if (process.env.MESSAGING_AUDIT_READ_ONLY !== "1") {
    throw new Error("Safety stop: set MESSAGING_AUDIT_READ_ONLY=1 to confirm this read-only audit.");
  }

  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const db = mongoose.connection.db;
    const [
      conversations, messages, notifications, memberships, users, students,
      guardians, guardianLinks, enrollments, assignments,
    ] = await Promise.all([
      Conversation.find({}).select("_id tenantId studentId enrollmentId guardianId parentUserId teacherUserId teacherAssignmentId type status parentUnreadCount teacherUnreadCount lastMessageAt").lean(),
      Message.find({}).select("_id tenantId conversationId senderUserId senderRole readAt createdAt").lean(),
      Notification.find({ eventType: "message_received" }).select("_id tenantId recipientUserId recipientRole sourceType sourceId eventKey").lean(),
      ConversationMember.find({}).select("_id tenantId conversationId userId roleAtJoin status").lean(),
      User.find({}).select("_id tenantId role status").lean(),
      Student.find({}).select("_id tenantId status userId").lean(),
      Guardian.find({}).select("_id tenantId status userId").lean(),
      StudentGuardian.find({}).select("_id tenantId studentId guardianId status receivesCommunication canAccessPortal isPrimary").lean(),
      Enrollment.find({}).select("_id tenantId studentId status classId sectionId academicYearId").lean(),
      TeacherAssignment.find({}).select("_id tenantId teacherId status classId sectionId academicYearId").lean(),
    ]);

    const byId = (items) => new Map(items.map((item) => [id(item._id), item]));
    const conversationById = byId(conversations);
    const userById = byId(users);
    const studentById = byId(students);
    const guardianById = byId(guardians);
    const enrollmentById = byId(enrollments);
    const assignmentById = byId(assignments);
    const linksByStudentGuardian = new Map(guardianLinks.map((link) => [`${id(link.studentId)}:${id(link.guardianId)}`, link]));
    const messagesByConversation = new Map();
    const exceptions = {
      conversationTenantOrReferenceIssues: [],
      inactiveOrMissingParentContext: [],
      inactiveOrMissingTeacherContext: [],
      duplicateLegacyConversationKeys: [],
      messageConversationTenantIssues: [],
      messageSenderTenantOrRoleIssues: [],
      unreadCounterMismatches: [],
      orphanOrCrossTenantMessageNotifications: [],
      notificationRecipientIssues: [],
      membershipTenantOrReferenceIssues: [],
    };
    const issueCounts = new Map();\n    const recordIssue = (name, item) => {\n      increment(issueCounts, name);\n      addSample(exceptions[name], item);\n    };\n    const conversationCounts = new Map();
    const conversationTypeCounts = new Map();
    const messageCounts = new Map();
    const unreadCounts = new Map();
    const notificationCounts = new Map();
    const membershipCounts = new Map();

    for (const conversation of conversations) {
      increment(conversationCounts, `${id(conversation.tenantId)}:${conversation.status || "unknown"}`);
      increment(conversationTypeCounts, conversation.type || "legacy_missing_type");
      const tenantId = id(conversation.tenantId);
      const student = studentById.get(id(conversation.studentId));
      const enrollment = enrollmentById.get(id(conversation.enrollmentId));
      const guardian = guardianById.get(id(conversation.guardianId));
      const parent = userById.get(id(conversation.parentUserId));
      const teacher = userById.get(id(conversation.teacherUserId));
      const assignment = assignmentById.get(id(conversation.teacherAssignmentId));
      const issues = [];
      for (const [name, record] of [["student", student], ["enrollment", enrollment], ["guardian", guardian], ["parentUser", parent], ["teacherUser", teacher], ["teacherAssignment", assignment]]) {
        if (!record) issues.push(`missing_${name}`);
        else if (id(record.tenantId) !== tenantId) issues.push(`${name}_tenant_mismatch`);
      }
      if (student && enrollment && id(enrollment.studentId) !== id(student._id)) issues.push("enrollment_student_mismatch");
      if (enrollment && assignment && (
        id(enrollment.classId) !== id(assignment.classId)
        || id(enrollment.academicYearId) !== id(assignment.academicYearId)
        || (assignment.sectionId && id(assignment.sectionId) !== id(enrollment.sectionId))
      )) issues.push("assignment_context_mismatch");
      if (issues.length) recordIssue("conversationTenantOrReferenceIssues", { conversationId: id(conversation._id), tenantId, issues });

      const link = linksByStudentGuardian.get(`${id(conversation.studentId)}:${id(conversation.guardianId)}`);
      const parentIssues = [];
      if (!parent || parent.role !== "parent" || parent.status !== "active") parentIssues.push("parent_user_missing_inactive_or_wrong_role");
      if (!guardian || guardian.status !== "active" || id(guardian.userId) !== id(conversation.parentUserId)) parentIssues.push("guardian_missing_inactive_or_not_linked_to_parent");
      if (!link || id(link.tenantId) !== tenantId || link.status !== "active" || link.receivesCommunication !== true
        || !(link.canAccessPortal === true || (link.isPrimary === true && !Object.hasOwn(link, "canAccessPortal")))) {
        parentIssues.push("guardian_relationship_not_currently_authorized");
      }
      if (!student || student.status !== "active") parentIssues.push("student_missing_or_inactive");
      if (!enrollment || enrollment.status !== "active") parentIssues.push("enrollment_missing_or_inactive");
      if (parentIssues.length) recordIssue("inactiveOrMissingParentContext", { conversationId: id(conversation._id), issues: parentIssues });

      const teacherIssues = [];
      if (!teacher || teacher.role !== "teacher" || teacher.status !== "active") teacherIssues.push("teacher_user_missing_inactive_or_wrong_role");
      if (!assignment || assignment.status !== "active" || id(assignment.teacherId) !== id(conversation.teacherUserId)) teacherIssues.push("teacher_assignment_missing_inactive_or_not_linked");
      if (teacherIssues.length) recordIssue("inactiveOrMissingTeacherContext", { conversationId: id(conversation._id), issues: teacherIssues });
    }

    const legacyKeys = new Map();
    for (const conversation of conversations) {
      const key = [conversation.tenantId, conversation.studentId, conversation.guardianId, conversation.teacherUserId].map(id).join(":");
      if (!legacyKeys.has(key)) legacyKeys.set(key, []);
      legacyKeys.get(key).push(conversation._id);
    }
    for (const [key, ids] of legacyKeys) {
      if (ids.length > 1) recordIssue("duplicateLegacyConversationKeys", { key, conversationIds: ids.map(id) });
    }

    for (const message of messages) {
      increment(messageCounts, id(message.tenantId));
      if (!messagesByConversation.has(id(message.conversationId))) messagesByConversation.set(id(message.conversationId), []);
      messagesByConversation.get(id(message.conversationId)).push(message);
      const conversation = conversationById.get(id(message.conversationId));
      const sender = userById.get(id(message.senderUserId));
      if (!conversation || id(conversation.tenantId) !== id(message.tenantId)) {
        recordIssue("messageConversationTenantIssues", { messageId: id(message._id), conversationId: id(message.conversationId), issue: conversation ? "tenant_mismatch" : "missing_conversation" });
      }
      if (!sender || id(sender.tenantId) !== id(message.tenantId) || sender.role !== message.senderRole) {
        recordIssue("messageSenderTenantOrRoleIssues", { messageId: id(message._id), issue: !sender ? "missing_sender" : id(sender.tenantId) !== id(message.tenantId) ? "sender_tenant_mismatch" : "sender_role_mismatch" });
      }
    }

    for (const conversation of conversations) {
      const items = messagesByConversation.get(id(conversation._id)) || [];
      const unreadParent = items.filter((message) => message.readAt == null && message.senderRole === "teacher").length;
      const unreadTeacher = items.filter((message) => message.readAt == null && message.senderRole === "parent").length;
      const expectedParent = Number(conversation.parentUnreadCount || 0);
      const expectedTeacher = Number(conversation.teacherUnreadCount || 0);
      increment(unreadCounts, "conversations_checked");
      if (unreadParent !== expectedParent || unreadTeacher !== expectedTeacher) {
        recordIssue("unreadCounterMismatches", {
          conversationId: id(conversation._id), storedParentUnread: expectedParent,
          derivedParentUnread: unreadParent, storedTeacherUnread: expectedTeacher,
          derivedTeacherUnread: unreadTeacher,
        });
      }
    }

    for (const notification of notifications) {
      increment(notificationCounts, notification.sourceType || "missing_source_type");
      if (notification.sourceType !== "Conversation") continue;
      const conversation = conversationById.get(id(notification.sourceId));
      if (!conversation || id(conversation.tenantId) !== id(notification.tenantId)) {
        recordIssue("orphanOrCrossTenantMessageNotifications", {
          notificationId: id(notification._id),
          issue: !conversation ? "missing_conversation" : "conversation_tenant_mismatch",
        });
      }
      const recipient = userById.get(id(notification.recipientUserId));
      if (!recipient || id(recipient.tenantId) !== id(notification.tenantId) || recipient.role !== notification.recipientRole) {
        recordIssue("notificationRecipientIssues", {
          notificationId: id(notification._id),
          issue: !recipient ? "missing_recipient" : id(recipient.tenantId) !== id(notification.tenantId) ? "recipient_tenant_mismatch" : "recipient_role_mismatch",
        });
      }
    }

    for (const membership of memberships) {
      increment(membershipCounts, membership.status || "unknown");
      const conversation = conversationById.get(id(membership.conversationId));
      const user = userById.get(id(membership.userId));
      if (!conversation || id(conversation.tenantId) !== id(membership.tenantId)
        || !user || id(user.tenantId) !== id(membership.tenantId)) {
        recordIssue("membershipTenantOrReferenceIssues", {
          membershipId: id(membership._id),
          issue: !conversation ? "missing_conversation" : !user ? "missing_user"
            : id(conversation.tenantId) !== id(membership.tenantId) ? "conversation_tenant_mismatch"
              : "user_tenant_mismatch",
        });
      }
    }

    const summary = Object.fromEntries(Object.entries(exceptions).map(([key]) => [key, issueCounts.get(key) || 0]));
    const exceptionCount = Object.values(summary).reduce((total, count) => total + count, 0);
    const [dbStats, collections] = await Promise.all([
      db.stats(),
      db.listCollections({}, { nameOnly: true }).toArray(),
    ]);

    console.log(JSON.stringify({
      audit: "unified_messaging_baseline",
      readOnly: true,
      environment: env.nodeEnv,
      database: mongoose.connection.name,
      databaseSizeBytes: dbStats.dataSize,
      collectionsPresent: collections.filter((item) => ["conversations", "messages", "notifications", "conversationmembers"].includes(item.name)).map((item) => item.name),
      checked: {
        conversations: conversations.length,
        messages: messages.length,
        messageNotifications: notifications.length,
        conversationMembers: memberships.length,
        users: users.length,
        students: students.length,
        guardians: guardians.length,
        guardianRelationships: guardianLinks.length,
        enrollments: enrollments.length,
        teacherAssignments: assignments.length,
      },
      counts: {
        conversationsByTenantAndStatus: sortedCounts(conversationCounts),
        conversationsByType: sortedCounts(conversationTypeCounts),
        messagesByTenant: sortedCounts(messageCounts),
        messageNotificationsBySourceType: sortedCounts(notificationCounts),
        membershipsByStatus: sortedCounts(membershipCounts),
      },
      exceptionSummary: summary,
      exceptionSamplesTruncatedAt: SAMPLE_LIMIT,
      exceptions,
      notes: [
        "No documents were inserted, updated, or deleted.",
        "Message bodies and notification content are never selected or printed.",
        "Unread reconciliation assumes the legacy two-party parent-teacher model: unread teacher messages count toward the parent's counter, and unread parent messages count toward the teacher's counter.",
        "A populated legacy Message.readAt is a shared two-party read marker; it cannot be converted into an individual receipt timestamp for each participant without preserving this limitation.",
        "Exception arrays are capped at the first 100 samples per category; summary counts are complete even when samples are truncated.",
      ],
      exceptionSamplesAreCapped: true,
      exceptionCountIsSampled: false,
    }, null, 2));

    if (exceptionCount > 0) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error("Messaging baseline audit failed:", error);
  process.exitCode = 1;
});
