import { describe, expect, it } from "vitest";
import { planDemoTimetable } from "../scripts/demoTimetablePlanner.js";

const periods = Array.from({ length: 6 }, (_, index) => ({
  periodNumber: index + 1,
  startTime: `0${8 + Math.floor(index * 45 / 60)}:${String((index * 45) % 60).padStart(2, "0")}`,
  endTime: `0${8 + Math.floor((index + 1) * 45 / 60)}:${String(((index + 1) * 45) % 60).padStart(2, "0")}`,
}));

function assignment(id, classId, teacherId, subjectIndex) {
  return {
    _id: id, tenantId: "tenant", academicYearId: "year",
    classId: { _id: classId, name: classId },
    teacherId: { _id: teacherId, status: "active" },
    subjectId: { code: `S${subjectIndex}`, name: `Demo Subject ${subjectIndex}` },
    assignedBy: "admin", sectionId: null,
  };
}

describe("J&K demo timetable planner", () => {
  it("creates five weekly periods per assignment without class or teacher collisions", () => {
    const assignments = [
      ...Array.from({ length: 5 }, (_, index) => assignment(`a${index}`, "class-a", `teacher-${index}`, index)),
      ...Array.from({ length: 5 }, (_, index) => assignment(`b${index}`, "class-b", `teacher-${(index + 2) % 5}`, index)),
    ];

    const planned = planDemoTimetable({ assignments, periods });
    expect(planned).toHaveLength(50);
    for (const item of assignments) {
      expect(planned.filter((entry) => entry.assignmentId === item._id)).toHaveLength(5);
    }

    const classSlots = planned.map((entry) => `${entry.classId}:${entry.dayOfWeek}:${entry.periodNumber}`);
    const teacherSlots = planned.map((entry) => {
      const item = assignments.find((assignmentItem) => assignmentItem._id === entry.assignmentId);
      return `${item.teacherId._id}:${entry.dayOfWeek}:${entry.periodNumber}`;
    });
    expect(new Set(classSlots).size).toBe(classSlots.length);
    expect(new Set(teacherSlots).size).toBe(teacherSlots.length);
  });

  it("preserves existing periods and fills only missing assignment weekdays", () => {
    const item = assignment("assignment-a", "class-a", "teacher-a", 1);
    const existing = [{
      _id: "entry-a", assignmentId: { _id: "assignment-a", teacherId: "teacher-a" },
      classId: "class-a", dayOfWeek: 1, periodNumber: 2,
    }];
    const planned = planDemoTimetable({ assignments: [item], periods, existingEntries: existing });
    expect(planned).toHaveLength(4);
    expect(planned.some((entry) => entry.dayOfWeek === 1)).toBe(false);
    expect(planned.every((entry) => entry.assignmentId === "assignment-a")).toBe(true);
  });

  it("fails safely when the configured periods cannot fit the weekly assignments", () => {
    const assignments = [
      assignment("a1", "class-a", "teacher-a", 1),
      assignment("a2", "class-a", "teacher-b", 2),
    ];
    expect(() => planDemoTimetable({ assignments, periods: periods.slice(0, 1) })).toThrow(/five configured/);
  });
});
