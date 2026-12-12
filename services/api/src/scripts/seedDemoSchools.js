import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import env from "../config/env.js";
import { assertSafeSeedTarget, parseSeedArgs, fail } from "./demoSeedSafety.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import AcademicYear from "../models/AcademicYear.js";
import AcademicTerm from "../models/AcademicTerm.js";
import AcademicSchedule from "../models/AcademicSchedule.js";
import SchoolClass from "../models/SchoolClass.js";
import Section from "../models/Section.js";
import Subject from "../models/Subject.js";
import ClassSubject from "../models/ClassSubject.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Homework from "../models/Homework.js";
import HomeworkSubmission from "../models/HomeworkSubmission.js";
import Attendance from "../models/Attendance.js";
import GradingScale from "../models/GradingScale.js";
import Examination from "../models/Examination.js";
import ExamSubject from "../models/ExamSubject.js";
import ExamMark from "../models/ExamMark.js";
import FeeStructure from "../models/FeeStructure.js";
import FeeInvoice from "../models/FeeInvoice.js";
import FeePayment from "../models/FeePayment.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import Announcement from "../models/Announcement.js";
import Broadcast from "../models/Broadcast.js";
import BroadcastRecipient from "../models/BroadcastRecipient.js";
import Conversation from "../models/Conversation.js";
import ConversationMember from "../models/ConversationMember.js";
import Message from "../models/Message.js";
import MessageReceipt from "../models/MessageReceipt.js";
import Notification from "../models/Notification.js";

const PREFIX = "demo-school-erp-";
const PASSWORD = process.env.DEMO_SEED_PASSWORD?.trim() || randomBytes(18).toString("base64url");
const NOW = new Date();
const DAY = 86_400_000;
const profiles = {
  small: { name: "Small", classes: 8, sections: 2, students: 150, teachers: 12 },
  medium: { name: "Medium", classes: 13, sections: 3, students: 700, teachers: 40 },
  large: { name: "Large", classes: 15, sections: 4, students: 1800, teachers: 90 },
};
const firstNames = ["Aarav","Aanya","Vivaan","Diya","Advik","Anaya","Reyansh","Myra","Kabir","Sara","Arjun","Ira","Vihaan","Meera","Rohan","Zoya","Ishaan","Tara","Neil","Aisha"];
const lastNames = ["Sharma","Khan","Bhat","Singh","Dar","Malik","Kaul","Mir","Raina","Ahmed","Wani","Gupta","Qureshi","Lone","Rathore"];
const subjectsSeed = ["English","Mathematics","Science","Social Studies","Computer Science","Urdu","Hindi","Environmental Studies"];
const staffNames = ["Aditi Sharma","Farhan Ahmed","Nida Bhat","Rohan Singh","Mehak Dar","Kabir Malik","Sara Kaul","Irfan Mir","Ananya Raina","Zoya Ahmed","Arjun Wani","Mira Gupta"];
const roles = ["teacher","accountant","librarian","transport_manager"];
const pick = (items, index) => items[index % items.length];
const oid = () => new mongoose.Types.ObjectId();
const dateAt = (days) => new Date(NOW.getTime() + days * DAY);

const registry = () => mongoose.connection.collection("demo_seed_runs");
const tenantModels = [
  Staff, Student, Guardian, StudentGuardian, AcademicYear, AcademicTerm, SchoolClass,
  Section, Subject, ClassSubject, Enrollment, TeacherAssignment, AcademicSchedule, TimetableEntry, Homework, HomeworkSubmission, Attendance, GradingScale,
  Examination, ExamSubject, ExamMark, FeeStructure, FeeInvoice, FeePayment, Announcement,
  Broadcast, BroadcastRecipient, Conversation, ConversationMember, Message, MessageReceipt, Notification, SchoolSubscription,
];

async function cleanSeeded() {
  const runs = await registry().find({ generator: PREFIX }).toArray();
  const tenantIds = runs.flatMap((run) => run.tenantIds || []);
  if (!tenantIds.length) {
    console.log("No demo-school records are registered for cleanup.");
    return;
  }
  for (const Model of [...tenantModels].reverse()) {
    await Model.deleteMany({ tenantId: { $in: tenantIds } });
  }
  await User.deleteMany({ tenantId: { $in: tenantIds } });
  await Tenant.deleteMany({ _id: { $in: tenantIds }, slug: { $regex: `^${PREFIX}` } });
  await registry().deleteMany({ generator: PREFIX });
  console.log(`Removed ${tenantIds.length} registered demo school(s) and their seeded records.`);
}

async function validateTenantIntegrity(tenantId) {
  const [
    tenant, users, staff, students, guardians, relationships, years, classes,
    sections, subjects, enrollments, assignments, conversations, memberships, messages,
  ] = await Promise.all([
    Tenant.findById(tenantId).lean(),
    User.find({ tenantId }).lean(),
    Staff.find({ tenantId }).lean(),
    Student.find({ tenantId }).lean(),
    Guardian.find({ tenantId }).lean(),
    StudentGuardian.find({ tenantId }).lean(),
    AcademicYear.find({ tenantId }).lean(),
    SchoolClass.find({ tenantId }).lean(),
    Section.find({ tenantId }).lean(),
    Subject.find({ tenantId }).lean(),
    Enrollment.find({ tenantId }).lean(),
    TeacherAssignment.find({ tenantId }).lean(),
    Conversation.find({ tenantId }).lean(),
    ConversationMember.find({ tenantId }).lean(),
    Message.find({ tenantId }).lean(),
  ]);
  const failIntegrity = (message) => { throw new Error(`Demo tenant integrity check failed: ${message}`); };
  if (!tenant) failIntegrity("tenant record is missing");
  const userById = new Map(users.map((item) => [String(item._id), item]));
  const studentIds = new Set(students.map((item) => String(item._id)));
  const guardianIds = new Set(guardians.map((item) => String(item._id)));
  const yearIds = new Set(years.map((item) => String(item._id)));
  const classById = new Map(classes.map((item) => [String(item._id), item]));
  const sectionById = new Map(sections.map((item) => [String(item._id), item]));
  const subjectIds = new Set(subjects.map((item) => String(item._id)));
  const enrollmentIds = new Set(enrollments.map((item) => String(item._id)));
  const conversationIds = new Set(conversations.map((item) => String(item._id)));
  for (const item of [...staff, ...students, ...guardians]) {
    const linkedUser = item.userId && userById.get(String(item.userId));
    if (item.userId && !linkedUser) failIntegrity(`profile ${item._id} references a missing or cross-school user`);
  }
  for (const item of relationships) {
    if (!studentIds.has(String(item.studentId)) || !guardianIds.has(String(item.guardianId))) {
      failIntegrity(`guardian relationship ${item._id} crosses or misses a school record`);
    }
  }
  for (const item of sections) {
    if (!classById.has(String(item.classId))) failIntegrity(`section ${item._id} references a missing class`);
  }
  for (const item of enrollments) {
    const schoolClass = classById.get(String(item.classId));
    const section = item.sectionId && sectionById.get(String(item.sectionId));
    if (!studentIds.has(String(item.studentId)) || !yearIds.has(String(item.academicYearId)) ||
        !schoolClass || (item.sectionId && (!section || String(section.classId) !== String(item.classId)))) {
      failIntegrity(`enrollment ${item._id} has an invalid student, year, class, or section reference`);
    }
  }
  for (const item of assignments) {
    const teacher = userById.get(String(item.teacherId));
    const section = item.sectionId && sectionById.get(String(item.sectionId));
    if (!teacher || teacher.role !== "teacher" || !subjectIds.has(String(item.subjectId)) ||
        !yearIds.has(String(item.academicYearId)) || !classById.has(String(item.classId)) ||
        (item.sectionId && (!section || String(section.classId) !== String(item.classId)))) {
      failIntegrity(`teacher assignment ${item._id} has an invalid reference`);
    }
  }
  for (const item of memberships) {
    const user = userById.get(String(item.userId));
    if (!conversationIds.has(String(item.conversationId)) || !user) {
      failIntegrity(`conversation membership ${item._id} references a missing or cross-school record`);
    }
  }
  for (const item of messages) {
    if (!conversationIds.has(String(item.conversationId)) || !userById.has(String(item.senderUserId))) {
      failIntegrity(`message ${item._id} references a missing or cross-school record`);
    }
  }
  if (users.some((item) => String(item.tenantId) !== String(tenantId)) ||
      students.some((item) => String(item.tenantId) !== String(tenantId))) {
    failIntegrity("a user or student escaped its tenant boundary");
  }
  return {
    tenant: tenant.slug,
    validated: true,
    users: users.length,
    students: students.length,
    guardians: guardians.length,
    enrollments: enrollments.length,
    conversations: conversations.length,
    memberships: memberships.length,
    messages: messages.length,
  };
}

async function createSchool(profileKey, config, passwordHash, tenantId) {
  const suffix = profileKey;
  const tenant = await Tenant.create({
    _id: tenantId,
    name: `Demo ${config.name} School`,
    slug: `${PREFIX}${suffix}`,
    status: "active",
    contactEmail: `office+${suffix}@example.test`,
    timezone: "Asia/Kolkata",
    trialStartedAt: NOW,
    trialEndsAt: dateAt(30),
  });
  const makeUser = (firstName, lastName, role, suffixKey, phone = null, status = "active") =>
    new User({
      tenantId, firstName, lastName, role, status, phone,
      email: `${suffixKey}@${suffix}.demo.school-erp.example.test`,
      passwordHash,
    });

  const admin = await makeUser("Demo", "Administrator", "school_admin", "admin");
  const principal = await makeUser("Demo", "Principal", "principal", "principal");
  const staffUsers = [];
  const staffDocs = [];
  for (let i = 0; i < config.teachers; i += 1) {
    const fullName = pick(staffNames, i).split(" ");
    const role = i < Math.max(4, Math.floor(config.teachers * 0.72)) ? "teacher" : pick(roles.slice(1), i);
    const user = await makeUser(fullName[0], fullName[1], role, `staff${String(i + 1).padStart(3,"0")}`);
    staffUsers.push(user);
    staffDocs.push({
      tenantId, userId: user._id, employeeCode: `EMP-${String(i + 1).padStart(4,"0")}`,
      firstName: fullName[0], lastName: fullName[1], email: user.email, employeeType: role === "teacher" ? "teaching" : "non_teaching",
      designation: role === "teacher" ? "Teacher" : role.replace("_"," "), department: role === "teacher" ? "Academics" : "Administration",
      employmentType: "full_time", joiningDate: dateAt(-900 - i * 13), experienceYears: (i % 12) + 1,
      employmentStatus: i === config.teachers - 1 ? "on_leave" : "active",
    });
  }
  staffDocs.push(
    {
      tenantId, userId: admin._id, employeeCode: `EMP-${String(config.teachers + 1).padStart(4,"0")}`,
      firstName: admin.firstName, lastName: admin.lastName, email: admin.email,
      employeeType: "non_teaching", designation: "School Administrator", department: "Administration",
      employmentType: "full_time", joiningDate: dateAt(-1200), experienceYears: 8, employmentStatus: "active",
    },
    {
      tenantId, userId: principal._id, employeeCode: `EMP-${String(config.teachers + 2).padStart(4,"0")}`,
      firstName: principal.firstName, lastName: principal.lastName, email: principal.email,
      employeeType: "teaching", designation: "Principal", department: "Leadership",
      employmentType: "full_time", joiningDate: dateAt(-1800), experienceYears: 15, employmentStatus: "active",
    },
  );
  await Staff.insertMany(staffDocs);

  const academicYear = await AcademicYear.create({
    tenantId, name: "2026-2027", startDate: new Date("2026-04-01T00:00:00.000Z"),
    endDate: new Date("2027-03-31T00:00:00.000Z"), status: "active",
  });
  const term1 = await AcademicTerm.create({
    tenantId, academicYearId: academicYear._id, name: "Term 1",
    startDate: new Date("2026-04-01T00:00:00.000Z"), endDate: new Date("2026-09-30T00:00:00.000Z"),
    status: "completed", createdBy: admin._id, updatedBy: admin._id,
  });
  const term2 = await AcademicTerm.create({
    tenantId, academicYearId: academicYear._id, name: "Term 2",
    startDate: new Date("2026-10-01T00:00:00.000Z"), endDate: new Date("2027-03-31T00:00:00.000Z"),
    status: "active", createdBy: admin._id, updatedBy: admin._id,
  });

  const classDocs = [];
  for (let i = 0; i < config.classes; i += 1) {
    const label = i === 0 ? "Nursery" : i === 1 ? "LKG" : i === 2 ? "UKG" : `Class ${i - 2}`;
    classDocs.push({ _id: oid(), tenantId, academicYearId: academicYear._id, name: label, sortOrder: i, status: "active" });
  }
  await SchoolClass.insertMany(classDocs);
  const sectionDocs = [];
  for (const schoolClass of classDocs) {
    for (let s = 0; s < config.sections; s += 1) {
      sectionDocs.push({ _id: oid(), tenantId, classId: schoolClass._id, name: String.fromCharCode(65 + s), capacity: Math.ceil(config.students / (config.classes * config.sections)) + 10, status: "active" });
    }
  }
  await Section.insertMany(sectionDocs);

  const subjectDocs = await Subject.insertMany(subjectsSeed.map((name, i) => ({
    tenantId, name, code: `SUB${String(i + 1).padStart(2,"0")}`, category: i < 6 ? "core" : "elective", status: "active",
  })));
  const teacherPool = staffUsers.filter((user) => user.role === "teacher");
  const classSubjectDocs = [];
  const assignmentDocs = [];
  for (const [classIndex, schoolClass] of classDocs.entries()) {
    const count = Math.min(subjectDocs.length, classIndex < 3 ? 5 : 7);
    for (let s = 0; s < count; s += 1) {
      const subject = subjectDocs[s];
      const teacher = teacherPool[(classIndex * count + s) % teacherPool.length];
      classSubjectDocs.push({
        tenantId, academicYearId: academicYear._id, classId: schoolClass._id, subjectId: subject._id,
        category: s < 5 ? "compulsory" : "elective", weeklyPeriods: s < 5 ? 5 : 2,
        sortOrder: s, status: "active", createdBy: admin._id, updatedBy: admin._id,
      });
      if (classIndex === 0 && s === 0) {
        const sectionA = sectionDocs.find((section) => String(section.classId) === String(schoolClass._id) && section.name === "A");
        assignmentDocs.push({
          tenantId, teacherId: teacher._id, subjectId: subject._id, academicYearId: academicYear._id,
          classId: schoolClass._id, sectionId: sectionA._id, status: "active", assignedBy: admin._id,
        });
      } else {
        assignmentDocs.push({
          tenantId, teacherId: teacher._id, subjectId: subject._id, academicYearId: academicYear._id,
          classId: schoolClass._id, sectionId: null, status: "active", assignedBy: admin._id,
        });
      }
    }
  }
  await ClassSubject.insertMany(classSubjectDocs);
  const assignmentRecords = await TeacherAssignment.insertMany(assignmentDocs);
  await AcademicSchedule.create({
    tenantId, academicYearId: academicYear._id, updatedBy: admin._id,
    periods: [
      { periodNumber: 1, label: "Period 1", startTime: "08:30", endTime: "09:15" },
      { periodNumber: 2, label: "Period 2", startTime: "09:15", endTime: "10:00" },
      { periodNumber: 3, label: "Period 3", startTime: "10:15", endTime: "11:00" },
      { periodNumber: 4, label: "Period 4", startTime: "11:00", endTime: "11:45" },
    ],
    breaks: [{ label: "Morning break", startTime: "10:00", endTime: "10:15" }],
  });
  const timetableDocs = [];
  for (const schoolClass of classDocs) {
    for (const section of sectionDocs.filter((item) => String(item.classId) === String(schoolClass._id))) {
      const classAssignments = assignmentRecords.filter((item) =>
        String(item.classId) === String(schoolClass._id) &&
        (!item.sectionId || String(item.sectionId) === String(section._id))
      ).slice(0, 4);
      for (let day = 1; day <= 5; day += 1) {
        for (let period = 1; period <= 4; period += 1) {
          const assignment = classAssignments[(day + period - 2) % classAssignments.length];
          const startTimes = ["08:30", "09:15", "10:15", "11:00"];
          const endTimes = ["09:15", "10:00", "11:00", "11:45"];
          timetableDocs.push({
            tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
            sectionId: section._id, assignmentId: assignment._id, dayOfWeek: day,
            periodNumber: period, startTime: startTimes[period - 1], endTime: endTimes[period - 1],
            room: "Room " + ((day + period) % 12 + 1), status: "active", createdBy: admin._id,
          });
        }
      }
    }
  }
  await TimetableEntry.insertMany(timetableDocs);

  const gradingScale = await GradingScale.create({
    tenantId, name: "Demo Standard Grading", description: "Synthetic demo grading scale",
    bands: [
      { grade: "A+", minPercentage: 90, maxPercentage: 100, description: "Outstanding" },
      { grade: "A", minPercentage: 80, maxPercentage: 90, description: "Excellent" },
      { grade: "B", minPercentage: 70, maxPercentage: 80, description: "Very good" },
      { grade: "C", minPercentage: 50, maxPercentage: 70, description: "Good" },
      { grade: "D", minPercentage: 0, maxPercentage: 50, description: "Needs improvement" },
    ], status: "active", createdBy: admin._id, updatedBy: admin._id,
  });

  const guardianDocs = [];
  const studentDocs = [];
  const studentUsers = [];
  const guardianUsers = [];
  const relationshipDocs = [];
  const enrollmentDocs = [];
  const studentClassPlacement = [];
  for (let i = 0; i < config.students; i += 1) {
    const n = i + 1;
    const studentId = oid();
    const studentActive = i % 23 !== 0;
    const firstName = pick(firstNames, i);
    const lastName = pick(lastNames, i * 3 + 2);
    const classIndex = i % classDocs.length;
    const sectionIndex = Math.floor(i / classDocs.length) % config.sections;
    const schoolClass = classDocs[classIndex];
    const section = sectionDocs.find((item) => String(item.classId) === String(schoolClass._id) && item.name === String.fromCharCode(65 + sectionIndex));
    const studentUser = await makeUser(firstName, lastName, "student", `student${String(n).padStart(5,"0")}`, null, studentActive ? "active" : "suspended");
    studentUsers.push(studentUser);
    studentDocs.push({
      _id: studentId, tenantId, userId: studentUser._id, admissionNumber: `DEMO-${String(n).padStart(5,"0")}`,
      firstName, lastName, dateOfBirth: dateAt(-365 * (5 + (i % 12))), gender: i % 2 ? "female" : "male",
      admissionDate: i < 5 ? dateAt(-20 - i) : dateAt(-500 - i), guardianRelationship: "mother", guardianName: `Guardian ${n}`,
      guardianPhone: `+9198765${String(n).padStart(5,"0").slice(-5)}`, guardianEmail: `guardian${n}@${suffix}.demo.school-erp.example.test`,
      status: studentActive ? "active" : "inactive",
    });
    const guardianCount = i % 5 === 0 ? 2 : 1;
    for (let g = 0; g < guardianCount; g += 1) {
      const guardianId = oid();
      const guardianFirst = g === 0 ? "Parent" : "Second";
      const guardianUser = await makeUser(guardianFirst, lastName, "parent", `guardian${String(n).padStart(5,"0")}${g ? "b" : "a"}`);
      guardianUsers.push(guardianUser);
      guardianDocs.push({
        _id: guardianId, tenantId, userId: guardianUser._id, firstName: guardianFirst, lastName,
        phone: `+9198765${String(n * 2 + g).padStart(5,"0").slice(-5)}`,
        email: guardianUser.email, status: "active",
      });
      relationshipDocs.push({
        tenantId, studentId, guardianId, relationship: g === 0 ? "mother" : "father",
        isPrimary: g === 0, canAccessPortal: true, isEmergencyContact: g === 0,
        canPickup: true, receivesCommunication: true, communicationChannels: ["sms","whatsapp","email"],
        preferredLanguage: i % 7 === 0 ? "ur" : "en", status: "active",
      });
    }
    if (studentActive) {
      enrollmentDocs.push({
        tenantId, studentId, academicYearId: academicYear._id, classId: schoolClass._id,
        sectionId: section._id, enrollmentDate: i < 5 ? dateAt(-20 - i) : dateAt(-200), admissionType: i < 80 ? "initial" : "continuing", status: "active",
      });
      studentClassPlacement.push({ studentId, studentUserId: studentUser._id, schoolClass, section, index: i });
    }
  }
  await User.insertMany([admin, principal, ...staffUsers, ...studentUsers, ...guardianUsers]);
  await Student.insertMany(studentDocs);
  await Guardian.insertMany(guardianDocs);
  await StudentGuardian.insertMany(relationshipDocs);
  await Enrollment.insertMany(enrollmentDocs);
  const activeEnrollments = await Enrollment.find({ tenantId, status: "active" }).lean();
  const enrollmentByStudent = new Map(activeEnrollments.map((enrollment) => [String(enrollment.studentId), enrollment]));

  await SchoolSubscription.create({
    tenantId, planId: null, planName: "Demo Trial", billingInterval: "trial", amount: 0, currency: "INR",
    isTrial: true, trialEndsAt: dateAt(30), status: "active", startsAt: NOW,
    currentPeriodStartsAt: NOW, currentPeriodEndsAt: dateAt(30), createdBy: admin._id,
    notes: "Synthetic demo trial subscription",
  });

  const attendanceDocs = [];
  for (let d = 1; d <= 30; d += 1) {
    const date = dateAt(-d);
    for (const placement of studentClassPlacement) {
      if (placement.index % 7 === 0) continue;
      attendanceDocs.push({
        tenantId, studentId: placement.studentId,
        enrollmentId: enrollmentByStudent.get(String(placement.studentId))._id,
        academicYearId: academicYear._id, classId: placement.schoolClass._id, sectionId: placement.section._id,
        date, status: placement.index % 19 === 0 ? "late" : placement.index % 17 === 0 ? "absent" : "present",
        remarks: "", markedBy: teacherPool[placement.index % teacherPool.length]._id,
      });
    }
  }
  await Attendance.insertMany(attendanceDocs);

  const homeworkDocs = [];
  for (const schoolClass of classDocs) {
    const subject = subjectDocs[0];
    const assignment = assignmentRecords.find((item) => String(item.classId) === String(schoolClass._id) && String(item.subjectId) === String(subject._id));
    const section = sectionDocs.find((item) => String(item.classId) === String(schoolClass._id) && item.name === "A");
    homeworkDocs.push({
      _id: oid(), tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
      sectionId: section._id, subjectId: subject._id, teacherId: assignment.teacherId,
      title: "Practice worksheet", instructions: "Complete the practice questions in your notebook and bring your work to the next class.",
      assignedDate: dateAt(-4), dueDate: dateAt(3), status: "published",
    });
  }
  const homeworkRecords = await Homework.insertMany(homeworkDocs);
  const homeworkSubmissions = [];
  for (const homework of homeworkRecords) {
    const eligible = activeEnrollments.filter((enrollment) =>
      String(enrollment.classId) === String(homework.classId) &&
      String(enrollment.sectionId) === String(homework.sectionId)
    ).slice(0, 8);
    for (const enrollment of eligible) homeworkSubmissions.push({
      tenantId, homeworkId: homework._id, enrollmentId: enrollment._id,
      studentId: enrollment.studentId,
      answer: "Completed the assigned practice questions.",
      submittedAt: dateAt(-1), status: "submitted",
    });
  }
  if (homeworkSubmissions.length) await HomeworkSubmission.insertMany(homeworkSubmissions);

  const feeStructures = await FeeStructure.insertMany(classDocs.map((schoolClass) => ({
    tenantId, academicYearId: academicYear._id, classId: schoolClass._id, name: "Annual fee plan",
    items: [
      { name: "Tuition fee", amount: 18000, frequency: "annually" },
      { name: "Activity fee", amount: 2500, frequency: "annually" },
      { name: "Transport fee", amount: 0, frequency: "annually" },
    ], status: "active",
  })));
  const invoices = [];
  for (let i = 0; i < activeEnrollments.length; i += 1) {
    const enrollment = activeEnrollments[i];
    const structure = feeStructures.find((item) => String(item.classId) === String(enrollment.classId));
    const total = structure.items.reduce((sum, item) => sum + item.amount, 0);
    const paidAmount = i % 4 === 0 ? total : i % 4 === 1 ? Math.round(total / 2) : 0;
    invoices.push({
      tenantId, enrollmentId: enrollment._id, studentId: enrollment.studentId, academicYearId: academicYear._id,
      feeStructureId: structure._id, invoiceNumber: `INV-${suffix.toUpperCase()}-${String(i + 1).padStart(6,"0")}`,
      items: structure.items.filter((item) => item.amount > 0).map((item) => ({ name: item.name, amount: item.amount, frequency: item.frequency })),
      totalAmount: total, paidAmount, dueDate: dateAt(30), status: paidAmount === total ? "paid" : paidAmount > 0 ? "partial" : "unpaid",
    });
  }
  const invoiceDocs = await FeeInvoice.insertMany(invoices);
  const payments = invoiceDocs.filter((invoice) => invoice.paidAmount > 0).map((invoice, i) => ({
    tenantId, invoiceId: invoice._id, receiptNumber: `RCT-${suffix.toUpperCase()}-${String(i + 1).padStart(6,"0")}`,
    amount: invoice.paidAmount, paymentDate: dateAt(-i % 20), method: i % 2 ? "upi" : "cash",
    reference: `DEMO-PAY-${suffix}-${i + 1}`, receivedBy: admin._id, status: "posted",
  }));
  if (payments.length) await FeePayment.insertMany(payments);

  const demoExaminations = [];
  const marks = [];
  for (const [classIndex, schoolClass] of classDocs.entries()) {
    const classSubjects = subjectDocs.slice(0, 3);
    const classCurriculum = classSubjectDocs.filter((item) => String(item.classId) === String(schoolClass._id));
    for (const [examIndex, offset] of [-90, -10].entries()) {
      const exam = await Examination.create({
        tenantId, academicTermId: examIndex === 0 ? term1._id : term2._id,
        academicYearId: academicYear._id, classId: schoolClass._id,
        sectionId: null, name: examIndex === 0 ? "Mid-term Assessment" : "Term 2 Assessment",
        startDate: dateAt(offset), endDate: dateAt(offset + 2), status: "published",
        curriculumSnapshot: classCurriculum.map((item) => {
          const subject = subjectDocs.find((subject) => String(subject._id) === String(item.subjectId));
          return { subjectId: subject._id, subjectName: subject.name, subjectCode: subject.code, category: item.category, weeklyPeriods: item.weeklyPeriods, sortOrder: item.sortOrder };
        }),
        gradingScaleSnapshot: { gradingScaleId: gradingScale._id, name: gradingScale.name, bands: gradingScale.bands },
        createdBy: admin._id,
      });
      demoExaminations.push(exam);
      const examSubjects = await ExamSubject.insertMany(classSubjects.map((subject, subjectIndex) => ({
        tenantId, examinationId: exam._id, subjectId: subject._id,
        examDate: dateAt(offset + subjectIndex), startTime: "09:00", endTime: "10:30",
        maxMarks: 100, passMarks: 35, durationMinutes: 90,
      })));
      const examEnrollments = activeEnrollments.filter((enrollment) => String(enrollment.classId) === String(schoolClass._id)).slice(0, 25);
      for (const [studentIndex, enrollment] of examEnrollments.entries()) {
        for (const [subjectIndex, examSubject] of examSubjects.entries()) {
          const absent = studentIndex % 19 === 0;
          const base = 42 + ((studentIndex * 7 + subjectIndex * 11 + classIndex * 3) % 50);
          marks.push({
            tenantId, examinationId: exam._id, examSubjectId: examSubject._id,
            enrollmentId: enrollment._id, studentId: enrollment.studentId,
            absent, marksObtained: absent ? null : Math.min(99, base + examIndex * 6),
            remarks: absent ? "Absent" : "", enteredBy: teacherPool[subjectIndex % teacherPool.length]._id,
          });
        }
      }
    }
  }
  if (marks.length) await ExamMark.insertMany(marks);

  const schoolAnnouncement = await Announcement.create({
    tenantId, title: "Winter vacation notice", body: "The school will remain closed for the winter break. Please check the school calendar for reopening details.",
    category: "holiday", audienceType: "SCHOOL", academicYearId: academicYear._id, status: "published",
    createdBy: admin._id, updatedBy: admin._id, publishedAt: NOW,
    auditTrail: [{ action: "created", actorUserId: admin._id, actorRole: "school_admin" }, { action: "published", actorUserId: admin._id, actorRole: "school_admin" }],
  });
  const demoBroadcast = await Broadcast.create({
    tenantId, title: "Weather advisory", body: "Please follow official school updates during severe weather.",
    audience: { scope: "school", academicYearId: academicYear._id, roles: ["student","parent","teacher"] },
    status: "dispatching", scheduledAt: null, dispatchedAt: NOW, snapshotAt: NOW, completedAt: null,
    recipientCount: 0, queuedCount: 0,
    createdBy: admin._id, updatedBy: admin._id,
    auditTrail: [{ action: "created", actorUserId: admin._id }, { action: "dispatched", actorUserId: admin._id }],
  });
  const activeStudentIds = new Set(enrollmentDocs.map((item) => String(item.studentId)));
  const broadcastRecipients = [
    ...studentClassPlacement.map((item) => ({
      tenantId, broadcastId: demoBroadcast._id, recipientUserId: item.studentUserId,
      recipientRole: "student", relatedStudentIds: [item.studentId], status: "queued",
    })),
    ...relationshipDocs.filter((item) => activeStudentIds.has(String(item.studentId))).map((relationship) => {
      const guardian = guardianDocs.find((item) => String(item._id) === String(relationship.guardianId));
      return {
        tenantId, broadcastId: demoBroadcast._id, recipientUserId: guardian.userId,
        recipientRole: "parent", relatedStudentIds: [relationship.studentId], status: "queued",
      };
    }),
    ...teacherPool.map((teacher) => ({
      tenantId, broadcastId: demoBroadcast._id, recipientUserId: teacher._id,
      recipientRole: "teacher", relatedStudentIds: [], status: "queued",
    })),
  ];
  const broadcastRecipientRecords = broadcastRecipients.length
    ? await BroadcastRecipient.insertMany(broadcastRecipients)
    : [];
  if (broadcastRecipientRecords.length) {
    const notificationRecords = await Notification.insertMany(broadcastRecipientRecords.map((recipient) => ({
      tenantId, recipientUserId: recipient.recipientUserId, recipientRole: recipient.recipientRole,
      eventType: "broadcast_published", sourceType: "Broadcast", sourceId: demoBroadcast._id,
      eventKey: `demo-broadcast:${demoBroadcast._id}:${recipient.recipientUserId}`,
      title: demoBroadcast.title, body: demoBroadcast.body, link: "/notifications",
      relatedStudentIds: recipient.relatedStudentIds, deliveryStatus: "pending",
      attempts: 0, nextAttemptAt: NOW, emailDeliveryStatus: "skipped",
      emailDeliveryUpdatedAt: NOW,
    })));
    const notificationByUser = new Map(notificationRecords.map((item) => [String(item.recipientUserId), item._id]));
    await BroadcastRecipient.bulkWrite(broadcastRecipientRecords.map((recipient) => ({
      updateOne: {
        filter: { _id: recipient._id, tenantId },
        update: { $set: { notificationId: notificationByUser.get(String(recipient.recipientUserId)) } },
      },
    })));
  }
  await Broadcast.updateOne({ _id: demoBroadcast._id, tenantId }, {
    $set: { recipientCount: broadcastRecipients.length, queuedCount: broadcastRecipients.length },
  });

  const classGroup = await Conversation.create({
    tenantId, type: "class_group", title: "Class 1 · Section A",
    description: "Demo class discussion group", contextType: "section",
    contextId: sectionDocs.find((section) => String(section.classId) === String(classDocs[Math.min(3, classDocs.length - 1)]._id) && section.name === "A")._id,
    academicYearId: academicYear._id, memberCount: 0, membershipRevision: 0,
    settings: { onlyAdminsCanPost: false, allowReplies: true }, status: "open", createdBy: admin._id,
  });
  const announcementGroup = await Conversation.create({
    tenantId, type: "class_group", title: "Class 1 · Section A Announcements",
    description: "Teacher-only class announcements", contextType: "section",
    contextId: classGroup.contextId, academicYearId: academicYear._id,
    memberCount: 0, membershipRevision: 0,
    settings: { onlyAdminsCanPost: true, allowReplies: false }, status: "open",
    createdBy: teacherPool[0]._id,
  });
  const staffGroup = await Conversation.create({
    tenantId, type: "staff_group", title: "Academic Coordination",
    description: "Demo staff collaboration group", contextType: "none", contextId: null,
    academicYearId: academicYear._id, memberCount: 0, membershipRevision: 0,
    settings: { onlyAdminsCanPost: false, allowReplies: true }, status: "open", createdBy: admin._id,
  });
  const groupMembers = [
    { tenantId, conversationId: classGroup._id, userId: admin._id, roleAtJoin: "school_admin", memberType: "owner", status: "active" },
    ...studentClassPlacement.filter((p) => String(p.schoolClass._id) === String(classDocs[Math.min(3, classDocs.length - 1)]._id) && p.section.name === "A").slice(0, 40).map((p) => ({
      tenantId, conversationId: classGroup._id, userId: p.studentUserId, roleAtJoin: "student", memberType: "member", status: "active",
    })),
    { tenantId, conversationId: announcementGroup._id, userId: teacherPool[0]._id, roleAtJoin: "teacher", memberType: "owner", status: "active" },
    ...studentClassPlacement.filter((p) => String(p.schoolClass._id) === String(classDocs[Math.min(3, classDocs.length - 1)]._id) && p.section.name === "A").slice(0, 40).map((p) => ({
      tenantId, conversationId: announcementGroup._id, userId: p.studentUserId, roleAtJoin: "student", memberType: "member", status: "active",
    })),
    { tenantId, conversationId: staffGroup._id, userId: admin._id, roleAtJoin: "school_admin", memberType: "owner", status: "active" },
    { tenantId, conversationId: staffGroup._id, userId: principal._id, roleAtJoin: "principal", memberType: "member", status: "active" },
    ...staffUsers.slice(0, Math.min(12, staffUsers.length)).map((user) => ({
      tenantId, conversationId: staffGroup._id, userId: user._id, roleAtJoin: user.role, memberType: "member", status: "active",
    })),
  ];
  await ConversationMember.insertMany(groupMembers);
  await Conversation.updateOne({ _id: classGroup._id, tenantId }, { $set: { memberCount: groupMembers.filter((m) => String(m.conversationId) === String(classGroup._id)).length } });
  await Conversation.updateOne({ _id: announcementGroup._id, tenantId }, { $set: { memberCount: groupMembers.filter((m) => String(m.conversationId) === String(announcementGroup._id)).length } });
  await Conversation.updateOne({ _id: staffGroup._id, tenantId }, { $set: { memberCount: groupMembers.filter((m) => String(m.conversationId) === String(staffGroup._id)).length } });
  const privateConversation = await Conversation.create({
    tenantId, type: "staff_direct", title: "", description: "", contextType: "none",
    contextId: null, directKey: [String(admin._id), String(principal._id)].sort().join(":"),
    academicYearId: academicYear._id, memberCount: 2, membershipRevision: 0,
    settings: { onlyAdminsCanPost: false, allowReplies: true }, status: "open", createdBy: admin._id,
  });
  await ConversationMember.insertMany([
    { tenantId, conversationId: privateConversation._id, userId: admin._id, roleAtJoin: "school_admin", memberType: "owner", status: "active" },
    { tenantId, conversationId: privateConversation._id, userId: principal._id, roleAtJoin: "principal", memberType: "member", status: "active" },
  ]);
  const samplePlacement = studentClassPlacement[0];
  const sampleRelationship = relationshipDocs.find((item) => String(item.studentId) === String(samplePlacement.studentId) && item.isPrimary);
  const sampleGuardian = guardianDocs.find((item) => String(item._id) === String(sampleRelationship.guardianId));
  const sampleAssignment = assignmentRecords.find((item) => String(item.classId) === String(samplePlacement.schoolClass._id) && (!item.sectionId || String(item.sectionId) === String(samplePlacement.section._id)));
  const parentTeacherConversation = await Conversation.create({
    tenantId, type: "parent_teacher", title: `Parent–Teacher: ${samplePlacement.schoolClass.name}`,
    description: "Demo conversation linked to a student", contextType: "student", contextId: samplePlacement.studentId,
    studentId: samplePlacement.studentId, enrollmentId: enrollmentByStudent.get(String(samplePlacement.studentId))._id,
    guardianId: sampleGuardian._id, parentUserId: sampleGuardian.userId,
    teacherUserId: sampleAssignment.teacherId, teacherAssignmentId: sampleAssignment._id,
    academicYearId: academicYear._id, memberCount: 2, membershipRevision: 0,
    settings: { onlyAdminsCanPost: false, allowReplies: true }, status: "open", createdBy: sampleAssignment.teacherId,
  });
  await ConversationMember.insertMany([
    { tenantId, conversationId: parentTeacherConversation._id, userId: sampleGuardian.userId, roleAtJoin: "parent", memberType: "member", status: "active" },
    { tenantId, conversationId: parentTeacherConversation._id, userId: sampleAssignment.teacherId, roleAtJoin: "teacher", memberType: "owner", status: "active" },
  ]);
  const messages = [
    { tenantId, conversationId: classGroup._id, senderUserId: admin._id, senderRole: "school_admin", body: "Welcome to the class group. Assignments and class updates will be shared here.", messageType: "text", status: "active" },
    { tenantId, conversationId: announcementGroup._id, senderUserId: teacherPool[0]._id, senderRole: "teacher", body: "Please complete the reading exercise before Friday.", messageType: "text", status: "active" },
    { tenantId, conversationId: staffGroup._id, senderUserId: principal._id, senderRole: "principal", body: "Welcome to the academic coordination group.", messageType: "text", status: "active" },
    { tenantId, conversationId: privateConversation._id, senderUserId: admin._id, senderRole: "school_admin", body: "Please review the weekly academic update.", messageType: "text", status: "active" },
    { tenantId, conversationId: parentTeacherConversation._id, senderUserId: sampleAssignment.teacherId, senderRole: "teacher", body: "Welcome. I will share learning updates for your child here.", messageType: "text", status: "active" },
  ];
  const messageRecords = await Message.insertMany(messages);
  for (let i = 0; i < messageRecords.length; i += 1) {
    const message = messageRecords[i];
    await Conversation.updateOne({ _id: message.conversationId, tenantId }, {
      $set: {
        lastMessageId: message._id,
        lastMessageAt: message.createdAt,
        lastMessagePreview: message.body.slice(0, 180),
      },
    });
  }
  const messageReceipts = [];
  for (const message of messageRecords) {
    const recipients = groupMembers.filter((member) =>
      String(member.conversationId) === String(message.conversationId) &&
      String(member.userId) !== String(message.senderUserId) && member.status === "active"
    );
    for (const [index, recipient] of recipients.entries()) {
      messageReceipts.push({
        tenantId, conversationId: message.conversationId, messageId: message._id,
        userId: recipient.userId, deliveredAt: NOW,
        readAt: index % 2 === 0 ? NOW : null,
      });
    }
  }
  if (messageReceipts.length) await MessageReceipt.insertMany(messageReceipts);
  const integrity = await validateTenantIntegrity(tenantId);

  return {
    slug: tenant.slug, tenantId: String(tenantId), integrity, students: studentDocs.length,
    activeEnrollments: enrollmentDocs.length, guardians: guardianDocs.length,
    staff: staffDocs.length, classes: classDocs.length, sections: sectionDocs.length,
    attendance: attendanceDocs.length, timetable: timetableDocs.length, homework: homeworkRecords.length, homeworkSubmissions: homeworkSubmissions.length, invoices: invoices.length, exams: 1,
announcements: 1, broadcasts: 1, broadcastRecipients: broadcastRecipients.length,
    notifications: broadcastRecipientRecords.length, messageReceipts: messageReceipts.length, conversations: 5,
    demoLoginPassword: PASSWORD,
    adminLogin: admin.email,
    principalLogin: principal.email,
    teacherLogin: teacherPool[0]?.email ?? null,
    studentLogin: studentUsers[1]?.email ?? studentUsers[0]?.email ?? null,
    guardianLogin: guardianUsers[2]?.email ?? guardianUsers[0]?.email ?? null,
  };
}

async function main() {
  const options = parseSeedArgs(process.argv.slice(2));
  if (options.clean && options.dryRun) fail("--clean cannot be combined with --dry-run.");
  if (options.clean) {
    assertSafeSeedTarget({ nodeEnv: process.env.NODE_ENV, uri: env.mongoUri });
    await mongoose.connect(env.mongoUri);
    await cleanSeeded();
    await mongoose.disconnect();
    return;
  }
  const target = assertSafeSeedTarget({ nodeEnv: process.env.NODE_ENV, uri: env.mongoUri });
  const selected = options.profile === "all" ? Object.keys(profiles) : [options.profile];
  if (options.dryRun) {
    console.log(JSON.stringify({
      mode: "dry-run", target: { host: target.host, database: target.database, kind: target.kind },
      profiles: selected.map((key) => ({ profile: key, ...profiles[key] })),
      safeguards: ["NODE_ENV=test", "MONGO_TEST_URI only", "test database name required", "local or Atlas host allowlist", "no production URI fallback", "cleanup limited to registered demo tenant IDs"],
    }, null, 2));
    return;
  }
  if (Buffer.byteLength(PASSWORD, "utf8") < 12 || Buffer.byteLength(PASSWORD, "utf8") > 72) {
    fail("DEMO_SEED_PASSWORD must contain 12 to 72 UTF-8 bytes.");
  }
  await mongoose.connect(env.mongoUri);
  const existingRuns = await registry().find({ generator: PREFIX, profile: { $in: selected } }).toArray();
  const incompleteRuns = existingRuns.filter((run) => run.status !== "complete");
  if (incompleteRuns.length) fail("A previous demo seed run is incomplete. Run --clean before retrying.");
  const existingProfiles = new Set(existingRuns.map((run) => run.profile));
  const toCreate = selected.filter((profile) => !existingProfiles.has(profile));
  if (!toCreate.length) {
    console.log("All requested demo profiles already exist. Run --clean first to regenerate them.");
    await mongoose.disconnect();
    return;
  }
  const tenantIds = toCreate.map(() => oid());
  const runRecords = toCreate.map((profile, index) => ({
    generator: PREFIX, profile, tenantIds: [tenantIds[index]],
    status: "in_progress", createdAt: NOW, target: target.kind,
  }));
  await registry().insertMany(runRecords);
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  try {
    const summaries = [];
    for (let i = 0; i < toCreate.length; i += 1) {
      const summary = await createSchool(toCreate[i], profiles[toCreate[i]], passwordHash, tenantIds[i]);
      summaries.push(summary);
      await registry().updateOne({ _id: runRecords[i]._id }, { $set: { status: "complete", summary, completedAt: new Date() } });
    }
    console.log(JSON.stringify({
      target: { host: target.host, database: target.database, kind: target.kind },
      demoPassword: PASSWORD, schools: summaries,
    }, null, 2));
  } catch (error) {
    for (const record of runRecords) {
      await registry().updateOne({ _id: record._id }, { $set: { status: "failed", error: String(error.message), failedAt: new Date() } });
    }
    throw error;
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("Demo seed failed:", error.message);
    process.exitCode = 1;
  });
}
