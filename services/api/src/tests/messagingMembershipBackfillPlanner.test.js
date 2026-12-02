import { describe, expect, it } from "vitest";
import { buildLegacyMembershipBackfillPlan } from "../services/messagingMembershipBackfillPlanner.js";

const id = (value) => value.toString(16).padStart(24, "0");
function fixture() {
  const tenantId = id(1), conversationId = id(2), studentId = id(3), enrollmentId = id(4);
  const guardianId = id(5), parentId = id(6), teacherId = id(7), assignmentId = id(8);
  const conversation = {
    _id: conversationId, tenantId, type: "parent_teacher", studentId, enrollmentId,
    guardianId, parentUserId: parentId, teacherUserId: teacherId, teacherAssignmentId: assignmentId,
  };
  return {
    tenantId, conversationId, studentId, enrollmentId, guardianId, parentId, teacherId, assignmentId,
    conversations: [conversation],
    users: [
      { _id: parentId, tenantId, role: "parent", status: "active" },
      { _id: teacherId, tenantId, role: "teacher", status: "active" },
    ],
    students: [{ _id: studentId, tenantId, status: "active" }],
    guardians: [{ _id: guardianId, tenantId, userId: parentId, status: "active" }],
    guardianLinks: [{
      tenantId, studentId, guardianId, status: "active", receivesCommunication: true,
      canAccessPortal: true, isPrimary: true,
    }],
    enrollments: [{
      _id: enrollmentId, tenantId, studentId, status: "active",
      classId: id(9), sectionId: null, academicYearId: id(10),
    }],
    assignments: [{
      _id: assignmentId, tenantId, teacherId, status: "active",
      classId: id(9), sectionId: null, academicYearId: id(10),
    }],
    memberships: [],
  };
}

describe("legacy membership backfill planner", () => {
  it("plans exactly the eligible parent and teacher memberships without mutating inputs", () => {
    const data = fixture();
    const before = structuredClone(data);
    const plan = buildLegacyMembershipBackfillPlan(data);
    expect(plan.summary.plannedMembershipInserts).toBe(2);
    expect(plan.summary.eligibleConversations).toBe(1);
    expect(data).toEqual(before);
  });

  it("does not plan a parent whose guardian communication relationship is inactive", () => {
    const data = fixture();
    data.guardianLinks[0].status = "inactive";
    const plan = buildLegacyMembershipBackfillPlan(data);
    expect(plan.summary.plannedMembershipInserts).toBe(1);
    expect(plan.samples.ineligible[0].role).toBe("parent");
  });

  it("never reactivates existing inactive memberships, even when currently eligible", () => {
    const data = fixture();
    data.memberships.push({
      tenantId: data.tenantId, conversationId: data.conversationId,
      userId: data.parentId, roleAtJoin: "parent", status: "removed",
    });
    const plan = buildLegacyMembershipBackfillPlan(data);
    expect(plan.summary.plannedMembershipInserts).toBe(1);
    expect(plan.summary.inactiveMembershipsPreserved).toBe(1);
    expect(plan.samples.preservedInactive[0].existingStatus).toBe("removed");
  });

  it("flags active memberships whose current relationship has been revoked", () => {
    const data = fixture();
    data.guardianLinks[0].receivesCommunication = false;
    data.memberships.push({
      tenantId: data.tenantId, conversationId: data.conversationId,
      userId: data.parentId, roleAtJoin: "parent", status: "active",
    });
    const plan = buildLegacyMembershipBackfillPlan(data);
    expect(plan.summary.activeMembershipsNeedingReview).toBe(1);
    expect(plan.summary.plannedMembershipInserts).toBe(1);
  });

  it("does not treat a role mismatch as an insert or automatic repair", () => {
    const data = fixture();
    data.memberships.push({
      tenantId: data.tenantId, conversationId: data.conversationId,
      userId: data.parentId, roleAtJoin: "teacher", status: "active",
    });
    const plan = buildLegacyMembershipBackfillPlan(data);
    expect(plan.summary.roleMismatchMemberships).toBe(1);
    expect(plan.summary.plannedMembershipInserts).toBe(1);
  });

  it("ignores non-legacy conversation types and caps diagnostic samples", () => {
    const data = fixture();
    data.conversations.push({ ...data.conversations[0], _id: id(11), type: "group" });
    const plan = buildLegacyMembershipBackfillPlan({ ...data, sampleLimit: 1 });
    expect(plan.summary.legacyConversations).toBe(1);
    expect(plan.samples.plannedInserts).toHaveLength(1);
    expect(plan.samplesAreCapped).toBe(true);
  });

  it("supports legacy conversations whose type field is absent", () => {
    const data = fixture();
    delete data.conversations[0].type;
    expect(buildLegacyMembershipBackfillPlan(data).summary.plannedMembershipInserts).toBe(2);
  });
});
