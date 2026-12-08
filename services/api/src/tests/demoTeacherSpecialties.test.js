import { describe, expect, it } from "vitest";
import { inferTeacherSpecialties, specialtyMatchesSubject } from "../scripts/demoTeacherSpecialties.js";

describe("demo teacher speciality matching", () => {
  it("uses qualification and department evidence for subject matching", () => {
    expect(inferTeacherSpecialties({
      qualification: "M.Sc. Mathematics, B.Ed.",
      department: "Mathematics",
      designation: "TGT",
    })).toContain("Mathematics");
    expect(specialtyMatchesSubject(["Mathematics"], "Demo Mathematics")).toBe(true);
  });

  it("maps science disciplines to the school Science subject", () => {
    expect(inferTeacherSpecialties({ qualification: "M.Sc. Physics", designation: "PGT" })).toContain("Science");
  });

  it("does not confuse social science teachers with science teachers", () => {
    const subjects = inferTeacherSpecialties({ department: "Social Sciences" });
    expect(subjects).toContain("Social Studies");
    expect(subjects).not.toContain("Science");
  });

  it("does not treat Computer Science as general Science", () => {
    const subjects = inferTeacherSpecialties({
      qualification: "MCA Computers",
      designation: "Computer Science",
    });
    expect(subjects).not.toContain("Science");
    expect(specialtyMatchesSubject(subjects, "Demo Science")).toBe(false);
  });

  it("treats primary teachers as generalists only for primary subjects", () => {
    const subjects = inferTeacherSpecialties({ designation: "Primary Teacher" });
    expect(subjects).toEqual(expect.arrayContaining(["English", "Mathematics", "Environmental Studies"]));
    expect(specialtyMatchesSubject(subjects, "Demo Social Studies")).toBe(false);
  });

  it("does not invent a speciality from a generic teaching designation", () => {
    expect(inferTeacherSpecialties({ designation: "Teacher", department: "Administration" })).toEqual([]);
  });
});
