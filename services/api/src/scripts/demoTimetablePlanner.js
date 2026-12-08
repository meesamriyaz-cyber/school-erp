const slotKey = (parts) => parts.join(":");

export function planDemoTimetable({ assignments, periods, existingEntries = [], weekdays = [1, 2, 3, 4, 5] }) {
  if (!Array.isArray(assignments) || !Array.isArray(periods) || periods.length < 5) {
    throw new Error("At least five configured bell-schedule periods and valid teacher assignments are required.");
  }

  const normalizedPeriods = [...periods].sort((a, b) => a.periodNumber - b.periodNumber);
  const occupiedClass = new Set();
  const occupiedTeacher = new Set();
  const existingAssignmentDays = new Set();

  for (const entry of existingEntries) {
    const assignment = entry.assignmentId || {};
    const teacherId = assignment.teacherId?._id || assignment.teacherId;
    occupiedClass.add(slotKey([String(entry.classId?._id || entry.classId), entry.dayOfWeek, entry.periodNumber]));
    if (teacherId) occupiedTeacher.add(slotKey([String(teacherId), entry.dayOfWeek, entry.periodNumber]));
    existingAssignmentDays.add(slotKey([String(assignment._id || entry.assignmentId?._id || entry.assignmentId), entry.dayOfWeek]));
  }

  const ordered = [...assignments].sort((a, b) =>
    String(a.classId?.name || a.classId).localeCompare(String(b.classId?.name || b.classId)) ||
    String(a.subjectId?.code || a.subjectId?.name || a.subjectId).localeCompare(String(b.subjectId?.code || b.subjectId?.name || b.subjectId)) ||
    String(a._id).localeCompare(String(b._id))
  );
  const planned = [];

  for (const dayOfWeek of weekdays) {
    for (const [assignmentIndex, assignment] of ordered.entries()) {
      const assignmentIdValue = assignment._id;
      const classIdValue = assignment.classId?._id || assignment.classId;
      const teacherIdValue = assignment.teacherId?._id || assignment.teacherId;
      if (!assignmentIdValue || !classIdValue || !teacherIdValue) {
        throw new Error("Every demo assignment must include class, teacher and assignment IDs.");
      }
      const assignmentId = String(assignmentIdValue);
      if (existingAssignmentDays.has(slotKey([assignmentId, dayOfWeek]))) continue;
      const classId = String(classIdValue);
      const teacherId = String(teacherIdValue);

      const offset = (assignmentIndex + dayOfWeek - 1) % normalizedPeriods.length;
      let selected = null;
      for (let step = 0; step < normalizedPeriods.length; step += 1) {
        const period = normalizedPeriods[(offset + step) % normalizedPeriods.length];
        const classKey = slotKey([classId, dayOfWeek, period.periodNumber]);
        const teacherKey = slotKey([teacherId, dayOfWeek, period.periodNumber]);
        if (!occupiedClass.has(classKey) && !occupiedTeacher.has(teacherKey)) {
          selected = period;
          occupiedClass.add(classKey);
          occupiedTeacher.add(teacherKey);
          break;
        }
      }
      if (!selected) {
        throw new Error(`No conflict-free timetable slot is available for assignment ${assignmentId} on weekday ${dayOfWeek}.`);
      }
      planned.push({
        tenantId: assignment.tenantId,
        academicYearId: assignment.academicYearId,
        classId: assignment.classId?._id || assignment.classId,
        sectionId: assignment.sectionId?._id || assignment.sectionId || null,
        assignmentId: assignment._id,
        dayOfWeek,
        periodNumber: selected.periodNumber,
        startTime: selected.startTime,
        endTime: selected.endTime,
        room: assignment.room || "",
        status: "active",
        createdBy: assignment.assignedBy,
      });
      existingAssignmentDays.add(slotKey([assignmentId, dayOfWeek]));
    }
  }

  return planned;
}
