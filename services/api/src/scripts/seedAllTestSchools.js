import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import env from "../config/env.js";
import { assertSafeSeedTarget, fail } from "./demoSeedSafety.js";
import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import Guardian from "../models/Guardian.js";
import StudentGuardian from "../models/StudentGuardian.js";
import AcademicYear from "../models/AcademicYear.js";
import SchoolClass from "../models/SchoolClass.js";
import Section from "../models/Section.js";
import Subject from "../models/Subject.js";
import ClassSubject from "../models/ClassSubject.js";
import Enrollment from "../models/Enrollment.js";
import TeacherAssignment from "../models/TeacherAssignment.js";

const GENERATOR = "jk-test-school-population-v1";
const NOW = new Date();
const DAY = 86_400_000;
const PASSWORD = process.env.DEMO_SEED_PASSWORD?.trim() || randomBytes(18).toString("base64url");
const givenNames = [
  "Aarav","Ayaan","Aadil","Aamina","Aisha","Ananya","Arjun","Asifa","Bilal","Danish",
  "Devika","Farhan","Fiza","Gulzar","Hiba","Ibrahim","Ishaan","Jaspreet","Kabir","Kashif",
  "Mehak","Mudasir","Nazia","Omar","Parvez","Rida","Rohan","Sana","Shazia","Taha",
  "Tsering","Yash","Zara","Zoya","Yawar","Sahil","Nusrat","Rizwan","Suhail","Insha"
];
const familyNames = [
  "Bhat","Dar","Wani","Lone","Rather","Mir","Khan","Shah","Rather","Qureshi",
  "Raina","Kaul","Pandita","Koul","Mattoo","Hussain","Malik","Choudhary","Thakur",
  "Sharma","Singh","Jamwal","Manhas","Gupta","Bakshi","Zargar","Ganie","Magray",
  "Khan","Tsering","Angmo","Dorjay","Stanzin","Rathore"
];
const districts = [
  { district: "Srinagar", city: "Srinagar", postal: "190001" },
  { district: "Anantnag", city: "Anantnag", postal: "192101" },
  { district: "Baramulla", city: "Baramulla", postal: "193101" },
  { district: "Kupwara", city: "Kupwara", postal: "193222" },
  { district: "Budgam", city: "Budgam", postal: "191111" },
  { district: "Pulwama", city: "Pulwama", postal: "192301" },
  { district: "Jammu", city: "Jammu", postal: "180001" },
  { district: "Udhampur", city: "Udhampur", postal: "182101" },
  { district: "Kathua", city: "Kathua", postal: "184101" },
  { district: "Rajouri", city: "Rajouri", postal: "185131" },
  { district: "Leh", city: "Leh", postal: "194101" },
];
const subjectNames = ["English","Mathematics","Environmental Studies","Science","Social Studies","Urdu","Hindi","Computer Science"];
const pick = (items, index) => items[index % items.length];
const dateAt = (days) => new Date(NOW.getTime() + days * DAY);
const registry = () => mongoose.connection.collection("test_school_population_runs");

// Integration-test tenants are disposable fixtures, not real school workspaces.
function isAutomatedTestFixture(tenant) {
  const slug = String(tenant.slug ?? "").toLowerCase();
  const name = String(tenant.name ?? "").toLowerCase();
  return slug.startsWith("api-test-") || slug.startsWith("cert-") ||
    name.startsWith("api test school ") || /^certificate [ab] /.test(name);
}

function parseArgs(args) {
  const result = { dryRun: false };
  for (const arg of args) {
    if (arg === "--dry-run") result.dryRun = true;
    else fail("Unknown argument: " + arg);
  }
  return result;
}

function schoolRandom(slug) {
  let seed = 2166136261;
  for (const char of slug) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };
}

async function populateTenant(tenant, passwordHash) {
  const tenantId = tenant._id;
  const random = schoolRandom(tenant.slug);
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  let academicYear = await AcademicYear.findOne({ tenantId, status: "active" }).sort({ startDate: -1 });
  if (!academicYear) {
    const yearName = "2026-2027 Demo Population";
    academicYear = await AcademicYear.findOne({ tenantId, name: yearName });
    if (!academicYear) academicYear = await AcademicYear.create({
      tenantId, name: yearName, startDate: new Date("2026-04-01T00:00:00.000Z"),
      endDate: new Date("2027-03-31T23:59:59.999Z"), status: "active",
    });
    else {
      academicYear.status = "active";
      await academicYear.save();
    }
  }

  let admin = await User.findOne({ tenantId, role: "school_admin" }).sort({ createdAt: 1 });
  if (!admin) {
    admin = await User.create({
      tenantId, firstName: "Demo", lastName: "School Administrator",
      email: "demo.jk.admin@seed.school-erp.test", passwordHash, role: "school_admin", status: "active",
    });
  }

  const teacherCount = int(8, 18);
  const studentCount = int(70, 160);
  const classCount = int(6, 10);
  const sectionCount = int(2, 3);
  const teacherUsers = [];
  const staffDocs = [];
  for (let i = 0; i < teacherCount; i += 1) {
    const firstName = pick(givenNames, int(0, givenNames.length - 1));
    const lastName = pick(familyNames, int(0, familyNames.length - 1));
    const email = `demo.jk.teacher.${String(i + 1).padStart(3, "0")}@seed.school-erp.test`;
    const user = await User.create({
      tenantId, firstName, lastName, email, passwordHash,
      phone: `+91${String(7000000000 + int(100000000, 999999999))}`,
      role: "teacher", status: "active",
    });
    teacherUsers.push(user);
    staffDocs.push({
      tenantId, userId: user._id, employeeCode: `JKDEMO-T-${String(i + 1).padStart(4, "0")}`,
      firstName, lastName, email: user.email, phone: user.phone,
      employeeType: "teaching", designation: pick(["Primary Teacher","TGT","PGT","Pre-Primary Teacher","Subject Teacher"], i),
      department: pick(["Languages","Mathematics","Sciences","Social Sciences","Primary"], i),
      employmentType: pick(["full_time","full_time","part_time","contractual"], i),
      joiningDate: dateAt(-int(180, 3650)), experienceYears: int(1, 24),
      employmentStatus: i === teacherCount - 1 ? "on_leave" : "active",
    });
  }
  await Staff.insertMany(staffDocs);

  const classDocs = [];
  for (let i = 0; i < classCount; i += 1) {
    const className = i === 0 ? "Demo Nursery" : i === 1 ? "Demo LKG" : i === 2 ? "Demo UKG" : `Demo Class ${i - 2}`;
    let schoolClass = await SchoolClass.findOne({ tenantId, academicYearId: academicYear._id, name: className });
    if (!schoolClass) schoolClass = await SchoolClass.create({
      tenantId, academicYearId: academicYear._id, name: className, sortOrder: 900 + i, status: "active",
    });
    classDocs.push(schoolClass);
  }
  const sectionDocs = [];
  for (const [classIndex, schoolClass] of classDocs.entries()) {
    for (let s = 0; s < sectionCount; s += 1) {
      const name = `Demo ${String.fromCharCode(65 + s)}`;
      let section = await Section.findOne({ tenantId, classId: schoolClass._id, name });
      if (!section) section = await Section.create({
        tenantId, classId: schoolClass._id, name,
        capacity: Math.ceil(studentCount / classCount / sectionCount) + 10, status: "active",
      });
      sectionDocs.push(section);
    }
  }

  const subjects = [];
  for (let i = 0; i < subjectNames.length; i += 1) {
    const code = `JKDEMO${String(i + 1).padStart(2, "0")}`;
    let subject = await Subject.findOne({ tenantId, $or: [{ code }, { name: `Demo ${subjectNames[i]}` }] });
    if (!subject) subject = await Subject.create({
      tenantId, name: `Demo ${subjectNames[i]}`, code,
      category: i < 6 ? "core" : "elective", status: "active",
    });
    subjects.push(subject);
  }

  const studentDocs = [];
  const guardianDocs = [];
  const relationships = [];
  const enrollments = [];
  const createdStudentUsers = [];
  const usedDistricts = [];
  for (let i = 0; i < studentCount; i += 1) {
    const serial = String(i + 1).padStart(4, "0");
    const classIndex = i % classDocs.length;
    const schoolClass = classDocs[classIndex];
    const age = Math.max(3, Math.min(18, (classIndex < 3 ? 3 + classIndex : 6 + classIndex - 3) + int(-1, 1)));
    const firstName = pick(givenNames, int(0, givenNames.length - 1));
    const lastName = pick(familyNames, int(0, familyNames.length - 1));
    const guardianFirst = pick(["Amina","Shabir","Rukhsana","Mohammad","Farooq","Shazia","Razia","Sanjay","Sunita","Tsering","Sonam"], int(0, 10));
    const location = pick(districts, int(0, districts.length - 1));
    const email = `demo.jk.student.${serial}@seed.school-erp.test`;
    const studentUser = await User.create({
      tenantId, firstName, lastName, email, passwordHash, role: "student",
      status: i % 29 === 0 ? "suspended" : "active",
    });
    createdStudentUsers.push(studentUser);
    const guardianEmail = `demo.jk.guardian.${serial}@seed.school-erp.test`;
    const guardianUser = await User.create({
      tenantId, firstName: guardianFirst, lastName, email: guardianEmail, passwordHash,
      role: "parent", status: "active",
    });
    const guardian = await Guardian.create({
      tenantId, userId: guardianUser._id, firstName: guardianFirst, lastName,
      phone: `+91${String(6000000000 + i).slice(0, 10)}`,
      email: guardianEmail, status: "active",
    });
    const student = await Student.create({
      tenantId, userId: studentUser._id, admissionNumber: `JKDEMO-${serial}`,
      firstName, lastName, dateOfBirth: dateAt(-365 * age),
      gender: i % 2 ? "female" : "male", admissionDate: dateAt(-int(20, 1800)),
      guardianRelationship: "mother", guardianName: `${guardianFirst} ${lastName}`,
      guardianPhone: guardian.phone, guardianEmail,
      address: { line1: `House ${int(1, 240)}, Ward ${int(1, 12)}`, city: location.city,
        district: location.district, state: "Jammu and Kashmir", postalCode: location.postal, country: "India" },
      status: i % 29 === 0 ? "inactive" : "active",
    });
    guardianDocs.push(guardian);
    studentDocs.push(student);
    relationships.push({
      tenantId, studentId: student._id, guardianId: guardian._id, relationship: "mother",
      isPrimary: true, canAccessPortal: true, isEmergencyContact: true, canPickup: true,
      receivesCommunication: true, communicationChannels: ["sms","whatsapp","email"],
      preferredLanguage: i % 6 === 0 ? "ur" : "en", status: "active",
    });
    const section = sectionDocs.find((item) => String(item.classId) === String(schoolClass._id) &&
      item.name === `Demo ${String.fromCharCode(65 + (Math.floor(i / classDocs.length) % sectionCount))}`);
    if (student.status === "active") {
      enrollments.push({
        tenantId, studentId: student._id, academicYearId: academicYear._id,
        classId: schoolClass._id, sectionId: section._id,
        enrollmentDate: student.admissionDate, admissionType: "initial", status: "active",
      });
    }
    usedDistricts.push(location.district);
  }
  await StudentGuardian.insertMany(relationships);
  if (enrollments.length) await Enrollment.insertMany(enrollments);

  const assignments = [];
  for (const [classIndex, schoolClass] of classDocs.entries()) {
    for (let subjectIndex = 0; subjectIndex < 5; subjectIndex += 1) {
      const subject = subjects[subjectIndex];
      const existingClassSubject = await ClassSubject.findOne({
        tenantId, academicYearId: academicYear._id, classId: schoolClass._id, subjectId: subject._id,
      });
      if (!existingClassSubject) await ClassSubject.create({
        tenantId, academicYearId: academicYear._id, classId: schoolClass._id,
        subjectId: subject._id, category: subjectIndex < 4 ? "compulsory" : "elective",
        weeklyPeriods: subjectIndex < 4 ? 5 : 2, sortOrder: subjectIndex,
        status: "active", createdBy: admin._id, updatedBy: admin._id,
      });
      const teacher = teacherUsers[(classIndex * 3 + subjectIndex) % teacherUsers.length];
      const section = subjectIndex === 0
        ? sectionDocs.find((item) => String(item.classId) === String(schoolClass._id) && item.name === "Demo A")
        : null;
      const assignmentFilter = {
        tenantId, teacherId: teacher._id, subjectId: subject._id,
        academicYearId: academicYear._id, classId: schoolClass._id,
        sectionId: section?._id ?? null,
      };
      if (!await TeacherAssignment.exists(assignmentFilter)) assignments.push({
        ...assignmentFilter, status: "active", assignedBy: admin._id,
      });
    }
  }
  if (assignments.length) await TeacherAssignment.insertMany(assignments);

  return {
    school: tenant.name, slug: tenant.slug,
    teachers: teacherUsers.length, students: studentDocs.length,
    activeEnrollments: enrollments.length, guardians: guardianDocs.length,
    classes: classDocs.length, sections: sectionDocs.length,
    subjects: subjects.length, teacherAssignments: assignments.length,
    districtsRepresented: [...new Set(usedDistricts)].sort(),
    teacherLogin: teacherUsers[0]?.email ?? null,
    studentLogin: createdStudentUsers.find((user) => user.status === "active")?.email ?? null,
    guardianLogin: guardianDocs[0]?.email ?? null,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const target = assertSafeSeedTarget({ nodeEnv: process.env.NODE_ENV, uri: env.mongoUri });
  if (options.dryRun) {
    await mongoose.connect(env.mongoUri);
    const tenants = await Tenant.find({}).select("_id name slug status").sort({ name: 1 }).lean();
    const completed = await registry().find({ generator: GENERATOR, status: "complete" }).toArray();
    const completedIds = new Set(completed.map((item) => String(item.tenantId)));
    const schools = tenants.filter((tenant) => !isAutomatedTestFixture(tenant));
    const excludedFixtures = tenants.filter(isAutomatedTestFixture);
    console.log(JSON.stringify({
      mode: "dry-run", target: { host: target.host, database: target.database, kind: target.kind },
      schools: schools.map((tenant) => ({
        name: tenant.name, slug: tenant.slug, status: tenant.status,
        alreadyPopulated: completedIds.has(String(tenant._id)),
      })),
      excludedAutomatedTestFixtures: excludedFixtures.map((tenant) => ({
        name: tenant.name, slug: tenant.slug, reason: "automated integration-test tenant",
      })),
      schoolCount: schools.length,
      excludedFixtureCount: excludedFixtures.length,
      pendingSchoolCount: schools.filter((tenant) => !completedIds.has(String(tenant._id))).length,
      safeguards: ["NODE_ENV=test", "MONGO_TEST_URI only", "database name must contain test", "local or Atlas host allowlist", "no existing school records are overwritten", "one population run per tenant"],
    }, null, 2));
    await mongoose.disconnect();
    return;
  }
  if (Buffer.byteLength(PASSWORD, "utf8") < 12 || Buffer.byteLength(PASSWORD, "utf8") > 72) {
    fail("DEMO_SEED_PASSWORD must contain 12 to 72 UTF-8 bytes.");
  }
  await mongoose.connect(env.mongoUri);
  const allTenants = await Tenant.find({}).sort({ name: 1 }).lean();
  const excludedFixtures = allTenants.filter(isAutomatedTestFixture);
  const tenants = allTenants.filter((tenant) => !isAutomatedTestFixture(tenant));
  if (!tenants.length) fail("No eligible school tenants were found in the test database.");
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const summaries = [];
  try {
    for (const tenant of tenants) {
      const prior = await registry().findOne({ generator: GENERATOR, tenantId: tenant._id });
      if (prior?.status === "complete") {
        summaries.push({ school: tenant.name, slug: tenant.slug, skipped: true, reason: "already populated" });
        continue;
      }
      if (prior) fail(`An earlier population attempt for ${tenant.slug} is incomplete. Inspect that tenant before retrying.`);
      const run = { generator: GENERATOR, tenantId: tenant._id, schoolName: tenant.name, status: "in_progress", startedAt: new Date() };
      const { insertedId } = await registry().insertOne(run);
      try {
        const summary = await populateTenant(tenant, passwordHash);
        await registry().updateOne({ _id: insertedId }, { $set: { status: "complete", summary, completedAt: new Date() } });
        summaries.push(summary);
      } catch (error) {
        await registry().updateOne({ _id: insertedId }, { $set: { status: "failed", error: String(error.message), failedAt: new Date() } });
        throw new Error(`Population failed for ${tenant.slug}: ${error.message}`);
      }
    }
    console.log(JSON.stringify({
      target: { host: target.host, database: target.database, kind: target.kind },
      demoPassword: PASSWORD, schoolCount: tenants.length,
      excludedAutomatedTestFixtures: excludedFixtures.map((tenant) => ({ name: tenant.name, slug: tenant.slug })),
      schools: summaries,
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("J&K school population failed:", error.message);
    process.exitCode = 1;
  });
}
