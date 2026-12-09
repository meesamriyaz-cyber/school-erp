import dotenv from "dotenv";
dotenv.config({ path: new URL("../../.env", import.meta.url), override: false });

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import SchoolClass from "../models/SchoolClass.js";
import Section from "../models/Section.js";
import Subject from "../models/Subject.js";
import AcademicYear from "../models/AcademicYear.js";
import ConversationPolicy from "../models/ConversationPolicy.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import MessageEventOutbox from "../models/MessageEventOutbox.js";
import MessagingAuditLog from "../models/MessagingAuditLog.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import MessageAttachment from "../models/MessageAttachment.js";
import {
  createGroupConversation, inviteGroupMember, respondToGroupInvitation,
  changeGroupMembership, setGroupStatus,
} from "../services/messagingGroupLifecycleService.js";
import { authorizeConversationMember } from "../services/messagingAuthorizationService.js";
import { sendConversationMessage } from "../services/messagingMessageService.js";

const TEST_DATABASE = "school-erp-test";
const testMongoUri = process.env.MONGO_TEST_URI?.trim() || "";
const integrationDescribe = testMongoUri ? describe : describe.skip;

integrationDescribe("group lifecycle MongoDB integration", () => {
  let tenant;
  let teacher;
  let accountant;
  let otherAccountant;
  let classStudent;
  let classStudentRecord;
  let classAcademicYear;
  let classRecord;
  let classSection;
  let classSubject;
  let classTeacherAssignment;
  let transferClass;
  let transferEnrollment;
  const conversationIds = [];
  const userIds = [];
  let staffIds = [];
  let classFixtureIds = {};

  beforeAll(async () => {
    const match = testMongoUri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
    if (!match || decodeURIComponent(match[1]) !== TEST_DATABASE) {
      throw new Error(`Safety stop: expected ${TEST_DATABASE}`);
    }
    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== TEST_DATABASE) throw new Error("Safety stop: connected to unexpected database");
    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== "isdbgrid") throw new Error("MONGO_TEST_URI must support multi-document transactions");
    await Promise.all([
      Tenant.init(), User.init(), Staff.init(), Conversation.init(),
      ConversationMember.init(), MessageEventOutbox.init(), MessagingAuditLog.init(),
      Message.init(), MessageReceipt.init(), MessageAttachment.init(),
      Student.init(), Enrollment.init(), TeacherAssignment.init(), SchoolClass.init(),
      Subject.init(), AcademicYear.init(), Section.init(), ConversationPolicy.init(),
    ]);
    const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
    tenant = await Tenant.create({ name: `Group Lifecycle ${suffix}`, slug: `group-lifecycle-${suffix}`, status: "active" });
    const users = await User.create([
      { tenantId: tenant._id, firstName: "Group", lastName: "Teacher", email: `group-teacher-${suffix}@example.test`, passwordHash: "integration-test-only-hash", role: "teacher", status: "active" },
      { tenantId: tenant._id, firstName: "Group", lastName: "Accountant", email: `group-accountant-${suffix}@example.test`, passwordHash: "integration-test-only-hash", role: "accountant", status: "active" },
      { tenantId: tenant._id, firstName: "Group", lastName: "Other Accountant", email: `group-other-accountant-${suffix}@example.test`, passwordHash: "integration-test-only-hash", role: "accountant", status: "active" },
    ]);
    [teacher, accountant, otherAccountant] = users;
    classStudent = await User.create({
      tenantId: tenant._id, firstName: "Class", lastName: "Student",
      email: `group-class-student-${suffix}@example.test`,
      passwordHash: "integration-test-only-hash", role: "student", status: "active",
    });
    userIds.push(...users.map((item) => item._id), classStudent._id);
    classAcademicYear = await AcademicYear.create({
      tenantId: tenant._id, name: `Group Year ${suffix}`,
      startDate: new Date("2026-04-01"), endDate: new Date("2027-03-31"), status: "active",
    });
    classRecord = await SchoolClass.create({
      tenantId: tenant._id, academicYearId: classAcademicYear._id,
      name: `Group Class ${suffix}`, status: "active",
    });
    classSubject = await Subject.create({ tenantId: tenant._id, name: `Group Subject ${suffix}` });
    classSection = await Section.create({ tenantId: tenant._id, classId: classRecord._id, name: "A", status: "active" });
    classStudentRecord = await Student.create({
      tenantId: tenant._id, userId: classStudent._id,
      admissionNumber: `GROUP-${suffix}`, firstName: "Class Student",
      admissionDate: new Date(), status: "active",
    });
    await Enrollment.create({
      tenantId: tenant._id, studentId: classStudentRecord._id,
      academicYearId: classAcademicYear._id, classId: classRecord._id,
      enrollmentDate: new Date(), admissionType: "initial", sectionId: classSection._id, status: "active",
    });
    classTeacherAssignment = await TeacherAssignment.create({
      tenantId: tenant._id, teacherId: teacher._id, subjectId: classSubject._id,
      academicYearId: classAcademicYear._id, classId: classRecord._id,
      status: "active", assignedBy: teacher._id,
    });
    classFixtureIds = {
      student: classStudentRecord._id, enrollment: (await Enrollment.findOne({ studentId: classStudentRecord._id }))._id,
      assignment: classTeacherAssignment._id, classId: classRecord._id,
      academicYear: classAcademicYear._id, subject: classSubject._id,
    };
    const staff = await Staff.create([accountant, otherAccountant].map((user) => ({
      tenantId: tenant._id, userId: user._id, firstName: user.firstName, lastName: user.lastName,
      employeeType: "non_teaching", designation: "Accountant", employmentType: "full_time",
      joiningDate: new Date(), employmentStatus: "active",
    })));
    staffIds = staff.map((item) => item._id);
  }, 30000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (conversationIds.length) {
        await MessagingAuditLog.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await MessageReceipt.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await Message.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await MessageAttachment.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await MessageEventOutbox.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await ConversationMember.deleteMany({ tenantId: tenant._id, conversationId: { $in: conversationIds } });
        await Conversation.deleteMany({ tenantId: tenant._id, _id: { $in: conversationIds } });
      }
      if (classFixtureIds.assignment) await TeacherAssignment.deleteMany({ tenantId: tenant._id, _id: classFixtureIds.assignment });
      if (classFixtureIds.enrollment) await Enrollment.deleteMany({ tenantId: tenant._id, _id: classFixtureIds.enrollment });
      if (classFixtureIds.student) await Student.deleteMany({ tenantId: tenant._id, _id: classFixtureIds.student });
      if (transferEnrollment?._id) await Enrollment.deleteOne({ tenantId: tenant._id, _id: transferEnrollment._id });
      if (transferClass?._id) await SchoolClass.deleteOne({ tenantId: tenant._id, _id: transferClass._id });
      if (classFixtureIds.classId) await SchoolClass.deleteMany({ tenantId: tenant._id, _id: classFixtureIds.classId });
      if (classSection?._id) await Section.deleteOne({ tenantId: tenant._id, _id: classSection._id });
      if (classFixtureIds.subject) await Subject.deleteMany({ tenantId: tenant._id, _id: classFixtureIds.subject });
      if (classFixtureIds.academicYear) await AcademicYear.deleteMany({ tenantId: tenant._id, _id: classFixtureIds.academicYear });
      await ConversationPolicy.deleteMany({ tenantId: tenant._id });
      if (staffIds.length) await Staff.deleteMany({ tenantId: tenant._id, _id: { $in: staffIds } });
      if (userIds.length) await User.deleteMany({ tenantId: tenant._id, _id: { $in: userIds } });
      if (tenant?._id) await Tenant.deleteOne({ _id: tenant._id });
      await mongoose.disconnect();
    }
  }, 30000);

  beforeEach(async () => {
    await MessagingAuditLog.deleteMany({ tenantId: tenant._id });
    await MessageReceipt.deleteMany({ tenantId: tenant._id });
    await Message.deleteMany({ tenantId: tenant._id });
    await MessageAttachment.deleteMany({ tenantId: tenant._id });
    await MessageEventOutbox.deleteMany({ tenantId: tenant._id });
    await ConversationMember.deleteMany({ tenantId: tenant._id });
    await Conversation.deleteMany({ tenantId: tenant._id, type: { $in: ["staff_group", "class_group"] } });
    conversationIds.length = 0;
  });

  async function createGroup() {
    const result = await createGroupConversation({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      type: "staff_group", title: "Lifecycle integration group",
      memberIds: [String(accountant._id)],
    });
    conversationIds.push(result.conversation._id);
    return result;
  }

  it("requires an active class and current teacher assignment and student enrollment for class groups", async () => {
    await ConversationPolicy.create({
      tenantId: tenant._id, messagingEnabled: true,
      studentMessagingEnabled: true, classGroupMessagingEnabled: true,
      studentAllowedRecipientRoles: ["teacher"],
      attachmentsEnabled: true,
      attachmentRolePermissions: { teacher: true },
    });
    const result = await createGroupConversation({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      type: "class_group", title: "Eligible class group",
      contextType: "class", contextId: classRecord._id, memberIds: [], deliveryMode: "announcement",
    });
    conversationIds.push(result.conversation._id);
    expect(result.invitedCount).toBe(0);
    expect(result.audienceCount).toBe(1);
    expect(result.conversation.settings).toMatchObject({ onlyAdminsCanPost: true, allowReplies: false });
    const classMembers = await ConversationMember.find({ tenantId: tenant._id, conversationId: result.conversation._id }).lean();
    expect(classMembers).toHaveLength(2);
    expect(classMembers.find((item) => String(item.userId) === String(classStudent._id))).toMatchObject({ roleAtJoin: "student", status: "active" });
    await expect(sendConversationMessage({
      tenantId: tenant._id, conversationId: result.conversation._id,
      senderUserId: classStudent._id, senderRole: "student", body: "Can I reply?",
    })).rejects.toMatchObject({ code: "MESSAGING_FORBIDDEN" });

    // The teacher is authorized by the class context, and the student recipient
    // must be revalidated against that same context rather than studentId.
    const classMessage = await sendConversationMessage({
      tenantId: tenant._id, conversationId: result.conversation._id,
      senderUserId: teacher._id, senderRole: "teacher", body: "Class 2 update",
    });
    expect(classMessage.created).toBe(true);
    expect(await MessageReceipt.countDocuments({
      tenantId: tenant._id, messageId: classMessage.message._id, userId: classStudent._id,
    })).toBe(1);

    const sectionResult = await createGroupConversation({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      type: "class_group", title: "Section A discussion",
      contextType: "section", contextId: classSection._id, memberIds: [], deliveryMode: "discussion",
    });
    conversationIds.push(sectionResult.conversation._id);
    expect(sectionResult.audienceCount).toBe(1);
    expect(sectionResult.conversation).toMatchObject({ contextType: "section", contextId: classSection._id, settings: { onlyAdminsCanPost: false, allowReplies: true } });

    const cleanAttachment = await MessageAttachment.create({
      tenantId: tenant._id, conversationId: sectionResult.conversation._id,
      uploadedBy: teacher._id, storageKey: `messaging-test/${randomUUID()}.jpg`,
      originalName: "section-update.jpg", mimeType: "image/jpeg", sizeBytes: 3,
      scanStatus: "clean", status: "active",
    });
    const sectionMessage = await sendConversationMessage({
      tenantId: tenant._id, conversationId: sectionResult.conversation._id,
      senderUserId: teacher._id, senderRole: "teacher",
      body: "Section A image update", attachmentIds: [cleanAttachment._id],
    });
    expect(sectionMessage.created).toBe(true);
    expect(sectionMessage.message.messageType).toBe("file");
    expect(await MessageAttachment.findOne({ _id: cleanAttachment._id }).lean()).toMatchObject({
      scanStatus: "clean", messageId: sectionMessage.message._id,
    });
    expect(await MessageReceipt.countDocuments({
      tenantId: tenant._id, messageId: sectionMessage.message._id, userId: classStudent._id,
    })).toBe(1);

    // A transferred student remains in the historical membership snapshot but
    // is excluded from delivery when their current enrollment no longer matches.
    // Enrollment placement fields are immutable. Model a real transfer by
    // ending the original enrollment and creating the student's new placement.
    transferClass = await SchoolClass.create({
      tenantId: tenant._id, academicYearId: classAcademicYear._id,
      name: `Transferred Class ${randomUUID().slice(0, 8)}`, status: "active",
    });
    const endedEnrollment = await Enrollment.updateOne({
      _id: classFixtureIds.enrollment, tenantId: tenant._id, status: "active",
    }, { $set: { status: "transferred", endedAt: new Date() } });
    expect(endedEnrollment.modifiedCount).toBe(1);
    transferEnrollment = await Enrollment.create({
      tenantId: tenant._id, studentId: classStudentRecord._id,
      academicYearId: classAcademicYear._id, classId: transferClass._id,
      enrollmentDate: new Date(), admissionType: "transfer",
      previousEnrollmentId: classFixtureIds.enrollment, status: "active",
    });
    await expect(sendConversationMessage({
      tenantId: tenant._id, conversationId: result.conversation._id,
      senderUserId: teacher._id, senderRole: "teacher", body: "No longer eligible",
    })).rejects.toMatchObject({ code: "MESSAGING_NO_RECIPIENTS" });

    await TeacherAssignment.deleteOne({ _id: classTeacherAssignment._id });
    await expect(createGroupConversation({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      type: "class_group", title: "Ineligible teacher",
      contextType: "class", contextId: classRecord._id, memberIds: [],
    })).rejects.toMatchObject({ code: "MESSAGING_RELATIONSHIP_NOT_ALLOWED" });

    classTeacherAssignment = await TeacherAssignment.create({
      tenantId: tenant._id, teacherId: teacher._id, subjectId: classSubject._id,
      academicYearId: classAcademicYear._id, classId: classRecord._id,
      status: "active", assignedBy: teacher._id,
    });
    classFixtureIds.assignment = classTeacherAssignment._id;
    await Enrollment.updateOne({ _id: classFixtureIds.enrollment }, { $set: { status: "withdrawn" } });
    await expect(createGroupConversation({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      type: "class_group", title: "Ineligible student",
      contextType: "class", contextId: classRecord._id, memberIds: [],
    })).rejects.toMatchObject({ code: "MESSAGING_NO_RECIPIENTS" });
  }, 30000);

  it("creates conversation, owner, pending invitation and audit atomically", async () => {
    const result = await createGroup();
    expect(result.invitedCount).toBe(1);
    expect(await Conversation.countDocuments({ _id: result.conversation._id, tenantId: tenant._id })).toBe(1);
    const members = await ConversationMember.find({ tenantId: tenant._id, conversationId: result.conversation._id }).lean();
    expect(members).toHaveLength(2);
    expect(members.find((item) => item.memberType === "owner").status).toBe("active");
    expect(members.find((item) => String(item.userId) === String(accountant._id)).status).toBe("invited");
    expect(await MessagingAuditLog.countDocuments({ tenantId: tenant._id, conversationId: result.conversation._id, action: "group.created" })).toBe(1);
  }, 30000);

  it("accepts an invitation once and keeps memberCount consistent", async () => {
    const { conversation } = await createGroup();
    const first = await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant", accept: true,
    });
    const retry = await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant", accept: true,
    });
    const persisted = await Conversation.findById(conversation._id).lean();
    expect(first).toMatchObject({ status: "active", changed: true });
    expect(retry).toMatchObject({ status: "active", changed: false });
    expect(persisted.memberCount).toBe(2);
    expect(await MessageEventOutbox.countDocuments({ tenantId: tenant._id, conversationId: conversation._id, eventType: "member.added" })).toBe(1);
  }, 30000);

  it("serializes concurrent acceptance attempts without double-counting membership", async () => {
    const { conversation } = await createGroup();
    const attempts = await Promise.all([
      respondToGroupInvitation({
        tenantId: tenant._id, conversationId: conversation._id,
        userId: accountant._id, role: "accountant", accept: true,
      }),
      respondToGroupInvitation({
        tenantId: tenant._id, conversationId: conversation._id,
        userId: accountant._id, role: "accountant", accept: true,
      }),
    ]);
    expect(attempts.filter((item) => item.changed)).toHaveLength(1);
    expect(attempts.every((item) => item.status === "active")).toBe(true);
    expect((await Conversation.findById(conversation._id).lean()).memberCount).toBe(2);
    expect(await MessageEventOutbox.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id, eventType: "member.added",
    })).toBe(1);
    expect(await MessagingAuditLog.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id, action: "member.invitation_accepted",
    })).toBe(1);
  }, 30000);

  it("declines an invitation without increasing the active member count", async () => {
    const { conversation } = await createGroup();
    const result = await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant", accept: false,
    });
    expect(result).toMatchObject({ status: "left", changed: true });
    expect((await Conversation.findById(conversation._id).lean()).memberCount).toBe(1);
    expect(await ConversationMember.countDocuments({ tenantId: tenant._id, conversationId: conversation._id, status: "left" })).toBe(1);
  }, 30000);

  it("rolls back group and owner when audit persistence fails", async () => {
    const spy = vi.spyOn(MessagingAuditLog, "create").mockRejectedValueOnce(new Error("injected audit failure"));
    try {
      await expect(createGroupConversation({
        tenantId: tenant._id, userId: teacher._id, role: "teacher",
        type: "staff_group", title: "Must roll back", memberIds: [],
      })).rejects.toThrow("injected audit failure");
    } finally {
      spy.mockRestore();
    }
    expect(await Conversation.countDocuments({ tenantId: tenant._id, type: "staff_group" })).toBe(0);
    expect(await ConversationMember.countDocuments({ tenantId: tenant._id })).toBe(0);
  }, 30000);

  it("prevents non-managers from inviting or removing members", async () => {
    const { conversation } = await createGroup();
    await expect(inviteGroupMember({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant",
      targetUserId: otherAccountant._id, targetRole: "accountant",
    })).rejects.toMatchObject({ code: "MESSAGING_FORBIDDEN" });
    await expect(changeGroupMembership({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant",
      targetUserId: teacher._id, action: "remove",
    })).rejects.toMatchObject({ code: "MESSAGING_FORBIDDEN" });
  }, 30000);

  it("transfers ownership atomically and preserves exactly one owner", async () => {
    const { conversation } = await createGroup();
    await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant", accept: true,
    });
    const result = await changeGroupMembership({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: accountant._id, action: "transfer_ownership",
    });
    expect(result).toMatchObject({ changed: true, memberType: "owner" });
    const members = await ConversationMember.find({
      tenantId: tenant._id, conversationId: conversation._id, status: "active",
    }).lean();
    expect(members.filter((member) => member.memberType === "owner")).toHaveLength(1);
    expect(members.find((member) => String(member.userId) === String(teacher._id)).memberType).toBe("moderator");
    expect(members.find((member) => String(member.userId) === String(accountant._id)).memberType).toBe("owner");
    expect(await MessagingAuditLog.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id, action: "member.ownership_transferred",
    })).toBe(1);
  }, 30000);

  it("serializes an invitation racing with group closure", async () => {
    const { conversation } = await createGroup();
    const outcomes = await Promise.allSettled([
      inviteGroupMember({
        tenantId: tenant._id, conversationId: conversation._id,
        userId: teacher._id, role: "teacher",
        targetUserId: otherAccountant._id, targetRole: "accountant",
      }),
      setGroupStatus({
        tenantId: tenant._id, conversationId: conversation._id,
        userId: teacher._id, role: "teacher", action: "close",
      }),
    ]);
    const persisted = await Conversation.findById(conversation._id).lean();
    expect(persisted.status).toBe("closed");
    const membership = await ConversationMember.findOne({
      tenantId: tenant._id, conversationId: conversation._id, userId: otherAccountant._id,
    }).lean();
    if (membership) {
      expect(membership.status).toBe("invited");
      expect(outcomes[0].status).toBe("fulfilled");
      expect(await MessagingAuditLog.countDocuments({
        tenantId: tenant._id, conversationId: conversation._id,
        action: "member.invited", targetUserId: otherAccountant._id,
      })).toBe(1);
    } else {
      expect(outcomes[0].status).toBe("rejected");
    }
    expect(outcomes[1].status).toBe("fulfilled");
  }, 30000);

  it("archives a closed group idempotently without duplicating audit records", async () => {
    const { conversation } = await createGroup();
    await setGroupStatus({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "close",
    });

    const first = await setGroupStatus({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "archive",
    });
    const archived = await Conversation.findById(conversation._id).lean();
    const auditCountAfterFirst = await MessagingAuditLog.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id, action: "conversation.archived",
    });
    const second = await setGroupStatus({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "archive",
    });
    const persisted = await Conversation.findById(conversation._id).lean();

    expect(first).toMatchObject({ changed: true, status: "archived" });
    expect(second).toMatchObject({ changed: false, status: "archived" });
    expect(persisted.archivedAt).toEqual(archived.archivedAt);
    expect(persisted.archivedBy).toEqual(archived.archivedBy);
    expect(await MessagingAuditLog.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id, action: "conversation.archived",
    })).toBe(auditCountAfterFirst);
    expect(auditCountAfterFirst).toBe(1);
  }, 30000);

  it("prevents moderators from removing or blocking another moderator", async () => {
    const { conversation } = await createGroup();
    await inviteGroupMember({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: otherAccountant._id, targetRole: "accountant",
    });
    await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant", accept: true,
    });
    await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: otherAccountant._id, role: "accountant", accept: true,
    });
    await changeGroupMembership({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: accountant._id, action: "promote",
    });
    await changeGroupMembership({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: otherAccountant._id, action: "promote",
    });

    for (const action of ["remove", "block"]) {
      await expect(changeGroupMembership({
        tenantId: tenant._id, conversationId: conversation._id,
        userId: accountant._id, role: "accountant",
        targetUserId: otherAccountant._id, action,
      })).rejects.toMatchObject({ code: "MESSAGING_FORBIDDEN" });
    }

    const persisted = await ConversationMember.find({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: { $in: [accountant._id, otherAccountant._id] },
    }).lean();
    expect(persisted).toHaveLength(2);
    expect(persisted.every((member) => member.status === "active" && member.memberType === "moderator")).toBe(true);
  }, 30000);

  it("removes, blocks and allows voluntary leave with consistent active member counts", async () => {
    const { conversation } = await createGroup();
    await inviteGroupMember({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: otherAccountant._id, targetRole: "accountant",
    });
    await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: accountant._id, role: "accountant", accept: true,
    });
    await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: otherAccountant._id, role: "accountant", accept: true,
    });

    const removed = await changeGroupMembership({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: accountant._id, action: "remove",
    });
    expect(removed).toMatchObject({ changed: true, status: "removed" });
    expect((await Conversation.findById(conversation._id).lean()).memberCount).toBe(2);

    const blocked = await changeGroupMembership({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: otherAccountant._id, action: "block",
    });
    expect(blocked).toMatchObject({ changed: true, status: "blocked" });
    expect((await Conversation.findById(conversation._id).lean()).memberCount).toBe(1);
    expect(await MessageEventOutbox.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id, eventType: "member.removed",
    })).toBe(2);
    expect(await MessagingAuditLog.countDocuments({
      tenantId: tenant._id, conversationId: conversation._id,
      action: { $in: ["member.removed", "member.blocked"] },
    })).toBe(2);

    const leaveGroup = await createGroup();
    await respondToGroupInvitation({
      tenantId: tenant._id, conversationId: leaveGroup.conversation._id,
      userId: accountant._id, role: "accountant", accept: true,
    });
    const left = await changeGroupMembership({
      tenantId: tenant._id, conversationId: leaveGroup.conversation._id,
      userId: accountant._id, role: "accountant", action: "leave",
    });
    expect(left).toMatchObject({ changed: true, status: "left" });
    expect((await Conversation.findById(leaveGroup.conversation._id).lean()).memberCount).toBe(1);
  }, 30000);

  it("does not disclose or mutate a group through a different tenant scope", async () => {
    const { conversation } = await createGroup();
    const foreignTenantId = new mongoose.Types.ObjectId();
    await expect(setGroupStatus({
      tenantId: foreignTenantId, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "close",
    })).rejects.toMatchObject({ code: "CONVERSATION_NOT_FOUND" });
    expect((await Conversation.findById(conversation._id).lean()).status).toBe("open");
  }, 30000);

  it("closes a group and prevents membership changes until the owner reopens it", async () => {
    const { conversation } = await createGroup();
    await setGroupStatus({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "close",
    });
    const closedConversation = await Conversation.findById(conversation._id).lean();
    expect(await authorizeConversationMember({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      conversation: closedConversation, allowClosed: true,
    })).toBe(true);
    expect(await authorizeConversationMember({
      tenantId: tenant._id, userId: teacher._id, role: "teacher",
      conversation: closedConversation, allowClosed: false,
    })).toBe(false);
    await expect(inviteGroupMember({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher",
      targetUserId: otherAccountant._id, targetRole: "accountant",
    })).rejects.toMatchObject({ code: "MESSAGING_CONVERSATION_MUST_BE_CLOSED" });
    await setGroupStatus({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "reopen",
    });
    expect((await Conversation.findById(conversation._id).lean()).status).toBe("open");
    await expect(setGroupStatus({
      tenantId: tenant._id, conversationId: conversation._id,
      userId: teacher._id, role: "teacher", action: "reopen",
    })).rejects.toMatchObject({ code: "MESSAGING_MEMBERSHIP_CONFLICT" });
  }, 30000);
});
