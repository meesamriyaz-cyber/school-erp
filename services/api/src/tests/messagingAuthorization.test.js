import { describe, expect, it } from "vitest";

import {
  getConversationPolicy,
  isRoleAllowedForConversation,
} from "../services/messagingAuthorizationService.js";

describe("messaging role policy", () => {
  it("allows only parent and teacher in legacy parent-teacher conversations", () => {
    for (const role of ["parent", "teacher"]) {
      expect(isRoleAllowedForConversation({ conversationType: "parent_teacher", role })).toBe(true);
    }
    for (const role of ["student", "principal", "school_admin", "platform_admin"]) {
      expect(isRoleAllowedForConversation({ conversationType: "parent_teacher", role })).toBe(false);
    }
  });

  it("allows active students to receive teacher messages without enabling student-initiated messaging", () => {
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "student", policy: {},
    })).toBe(true);
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "student",
      policy: { messagingEnabled: true, studentMessagingEnabled: true },
    })).toBe(true);
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "student",
      policy: { messagingEnabled: false, studentMessagingEnabled: true },
    })).toBe(false);
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "teacher",
      policy: { messagingEnabled: true, studentMessagingEnabled: false },
    })).toBe(true);
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "student",
      policy: { messagingEnabled: true, teacherStudentMessagingEnabled: false },
    })).toBe(false);
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "student",
      policy: { messagingEnabled: true, teacherStudentMessagingEnabled: false },
    })).toBe(false);
    expect(isRoleAllowedForConversation({
      conversationType: "student_teacher", role: "teacher",
      policy: { messagingEnabled: true, teacherStudentMessagingEnabled: false },
    })).toBe(false);
  });

  it("keeps parent groups opt-in and student peer conversations unsupported", () => {
    expect(isRoleAllowedForConversation({
      conversationType: "parent_group", role: "parent", policy: {},
    })).toBe(false);
    expect(isRoleAllowedForConversation({
      conversationType: "parent_group", role: "parent",
      policy: { parentGroupMessagingEnabled: true },
    })).toBe(true);
    expect(isRoleAllowedForConversation({
      conversationType: "direct", role: "student",
      policy: { studentMessagingEnabled: true, studentPeerMessagingEnabled: true },
    })).toBe(false);
  });

  it("allows staff groups for active school staff roles but never platform administrators", () => {
    for (const role of ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager"]) {
      expect(isRoleAllowedForConversation({
        conversationType: "staff_group", role, policy: {},
      })).toBe(true);
    }
    expect(isRoleAllowedForConversation({
      conversationType: "staff_group", role: "platform_admin", policy: {},
    })).toBe(false);
  });

  it("requires class-group policy and student messaging opt-in for students", () => {
    expect(isRoleAllowedForConversation({
      conversationType: "class_group", role: "student",
      policy: { classGroupMessagingEnabled: true },
    })).toBe(false);
    expect(isRoleAllowedForConversation({
      conversationType: "class_group", role: "student",
      policy: { classGroupMessagingEnabled: true, studentMessagingEnabled: true },
    })).toBe(true);
  });

  it("returns conservative defaults when a school has no policy document", async () => {
    const policy = await getConversationPolicy(null);
    expect(policy).toBeNull();
  });
});
