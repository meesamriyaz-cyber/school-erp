import { describe, expect, it } from "vitest";
import { isRecipientRoleAllowed } from "../services/messagingRecipientService.js";

describe("messaging recipient role policy", () => {
  it("limits student recipients to the school's explicit allow-list", () => {
    const policy = {
      messagingEnabled: true,
      studentMessagingEnabled: true,
      studentAllowedRecipientRoles: ["teacher", "principal"],
    };
    expect(isRecipientRoleAllowed({ senderRole: "student", recipientRole: "teacher", policy })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "student", recipientRole: "principal", policy })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "student", recipientRole: "school_admin", policy })).toBe(false);
    expect(isRecipientRoleAllowed({ senderRole: "student", recipientRole: "parent", policy })).toBe(false);
  });

  it("keeps student messaging disabled by default", () => {
    expect(isRecipientRoleAllowed({
      senderRole: "student", recipientRole: "teacher", policy: {},
    })).toBe(false);
    expect(isRecipientRoleAllowed({
      senderRole: "student", recipientRole: "teacher",
      policy: { messagingEnabled: false, studentMessagingEnabled: true, studentAllowedRecipientRoles: ["teacher"] },
    })).toBe(false);
  });

  it("allows parents to contact teachers but not peer parents", () => {
    expect(isRecipientRoleAllowed({ senderRole: "parent", recipientRole: "teacher" })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "parent", recipientRole: "parent" })).toBe(false);
  });

  it("allows teacher-to-student recipients by the dedicated inbound messaging policy", () => {
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "parent", policy: {} })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "student", policy: {} })).toBe(true);
    expect(isRecipientRoleAllowed({
      senderRole: "teacher", recipientRole: "student",
      policy: { messagingEnabled: true, studentMessagingEnabled: true, studentAllowedRecipientRoles: ["teacher"] },
    })).toBe(true);
  });

  it("restricts staff direct recipients to other school staff and excludes platform admins", () => {
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "accountant" })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "teacher" })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "principal", recipientRole: "principal" })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "school_admin", recipientRole: "school_admin" })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "platform_admin" })).toBe(false);
    expect(isRecipientRoleAllowed({ senderRole: "platform_admin", recipientRole: "teacher" })).toBe(false);
  });
  it("keeps teacher-to-student delivery separate from student-initiated messaging", () => {
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "student", policy: { messagingEnabled: true } })).toBe(true);
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "student", policy: { messagingEnabled: true, teacherStudentMessagingEnabled: false } })).toBe(false);
    expect(isRecipientRoleAllowed({ senderRole: "teacher", recipientRole: "student", policy: { messagingEnabled: false } })).toBe(false);
    expect(isRecipientRoleAllowed({ senderRole: "student", recipientRole: "teacher", policy: { messagingEnabled: true, studentMessagingEnabled: false } })).toBe(false);
  });
});