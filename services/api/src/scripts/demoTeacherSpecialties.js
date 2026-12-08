const SPECIALTY_RULES = [
  ["Environmental Studies", /\b(environmental studies|evs)\b/i],
  ["Mathematics", /\b(mathematics|maths|math|arithmetic)\b/i],
  ["English", /\b(english|literature|linguistics)\b/i],
  ["Science", /\b(sciences?|physics|chemistry|biology)\b/i],
  ["Social Studies", /\b(social studies|social sciences?|history|geography|civics|political science|economics)\b/i],
];

export function inferTeacherSpecialties(staff = {}) {
  const evidence = [staff.qualification, staff.department, staff.designation]
    .filter(Boolean).join(" ");
  const scienceEvidence = evidence
    .replace(/\bsocial sciences?\b/gi, "")
    .replace(/\bcomputer sciences?\b/gi, "");
  const specialties = new Set(
    SPECIALTY_RULES.filter(([name, pattern]) => pattern.test(name === "Science" ? scienceEvidence : evidence)).map(([name]) => name)
  );
  if (/\b(primary|pre-primary|elementary)\b/i.test(evidence)) {
    for (const subject of ["English", "Mathematics", "Environmental Studies"]) specialties.add(subject);
  }
  if (/\b(language|linguistics)\b/i.test(evidence) && !specialties.has("English")) specialties.add("English");
  return [...specialties];
}

export function specialtyMatchesSubject(specialties, subjectName = "") {
  const normalized = String(subjectName).replace(/^demo\s+/i, "").trim().toLowerCase();
  return specialties.some((specialty) => specialty.toLowerCase() === normalized);
}
