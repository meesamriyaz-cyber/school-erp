import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import env from "../config/env.js";
import { buildLegacyMembershipBackfillPlan } from "../services/messagingMembershipBackfillPlanner.js";

async function run() {
  if (process.env.MESSAGING_MEMBERSHIP_PLAN_READ_ONLY !== "1") {
    throw new Error("Safety stop: set MESSAGING_MEMBERSHIP_PLAN_READ_ONLY=1 to confirm this read-only plan.");
  }
  if (process.env.MESSAGING_MEMBERSHIP_PLAN_APPLY === "1") {
    throw new Error("Safety stop: this command is a read-only planner and never applies membership changes.");
  }
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const database = mongoose.connection.name;
    const [
      conversations, users, students, guardians, guardianLinks,
      enrollments, assignments, memberships,
    ] = await Promise.all([
      Conversation.find({ $or: [{ type: "parent_teacher" }, { type: { $exists: false } }] })
        .select("_id tenantId studentId enrollmentId guardianId parentUserId teacherUserId teacherAssignmentId type").lean(),
      User.find({}).select("_id tenantId role status").lean(),
      Student.find({}).select("_id tenantId status").lean(),
      Guardian.find({}).select("_id tenantId status userId").lean(),
      StudentGuardian.find({}).select("_id tenantId studentId guardianId status receivesCommunication canAccessPortal isPrimary").lean(),
      Enrollment.find({}).select("_id tenantId studentId status classId sectionId academicYearId").lean(),
      TeacherAssignment.find({}).select("_id tenantId teacherId status classId sectionId academicYearId").lean(),
      ConversationMember.find({}).select("_id tenantId conversationId userId roleAtJoin status").lean(),
    ]);
    const plan = buildLegacyMembershipBackfillPlan({
      conversations, users, students, guardians, guardianLinks,
      enrollments, assignments, memberships,
    });
    console.log(JSON.stringify({
      plan: "legacy_parent_teacher_membership_backfill",
      environment: env.nodeEnv,
      database,
      readOnly: true,
      checked: {
        conversations: conversations.length, users: users.length,
        students: students.length, guardians: guardians.length,
        guardianRelationships: guardianLinks.length, enrollments: enrollments.length,
        teacherAssignments: assignments.length, memberships: memberships.length,
      },
      ...plan,
      safeguards: [
        "No documents were inserted, updated, or deleted.",
        "Only legacy parent_teacher conversations and untyped legacy conversations are considered.",
        "Only currently eligible parent and teacher participants are candidates for insertion.",
        "Existing inactive, invited, left, removed, or blocked memberships are never reactivated or modified.",
        "Active memberships with revoked or invalid relationships are reported for manual review, never silently retained as authorized or automatically changed.",
        "No message bodies, notification content, or personal profile fields are selected or printed.",
      ],
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error("Messaging membership backfill plan failed:", error);
  process.exitCode = 1;
});
