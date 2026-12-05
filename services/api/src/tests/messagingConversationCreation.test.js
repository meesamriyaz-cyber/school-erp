import { describe, expect, it } from "vitest";
import {
  deriveConversationType,
  makeDirectKey,
} from "../services/messagingConversationCreationService.js";

describe("direct conversation identity", () => {
  it("derives only the supported one-to-one conversation types", () => {
    expect(deriveConversationType("parent", "teacher")).toBe("parent_teacher");
    expect(deriveConversationType("teacher", "parent")).toBe("parent_teacher");
    expect(deriveConversationType("student", "teacher")).toBe("student_teacher");
    expect(deriveConversationType("teacher", "student")).toBe("student_teacher");
    expect(deriveConversationType("teacher", "accountant")).toBe("staff_direct");
    expect(deriveConversationType("accountant", "principal")).toBe("staff_direct");
    expect(deriveConversationType("teacher", "teacher")).toBe("staff_direct");
    expect(deriveConversationType("principal", "principal")).toBe("staff_direct");
    expect(deriveConversationType("school_admin", "school_admin")).toBe("staff_direct");
    expect(() => deriveConversationType("parent", "parent")).toThrow();
    expect(() => deriveConversationType("student", "student")).toThrow();
  });

  it("creates stable, order-independent keys for staff direct conversations", () => {
    expect(makeDirectKey("staff_direct", "user-b", "user-a"))
      .toBe(makeDirectKey("staff_direct", "user-a", "user-b"));
  });

  it("scopes student-teacher direct keys to the student context", () => {
    const first = makeDirectKey("student_teacher", "teacher-a", "student-user", "student-a");
    const samePair = makeDirectKey("student_teacher", "student-user", "teacher-a", "student-a");
    const otherStudent = makeDirectKey("student_teacher", "teacher-a", "student-user", "student-b");
    expect(first).toBe(samePair);
    expect(first).not.toBe(otherStudent);
  });
});
