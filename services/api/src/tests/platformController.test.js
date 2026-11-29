
import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Tenant from "../models/Tenant.js";
import User from "../models/User.js";
import Session from "../models/Session.js";
import { hashPassword } from "../utils/password.js";
import { writeAuditEvent } from "../services/auditLogService.js";
import { createSchool, updateSchoolStatus } from "../controllers/platformController.js";

vi.mock("../models/Tenant.js", () => ({
  default: {
    create: vi.fn(),
    findById: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
}));

vi.mock("../models/User.js", () => ({
  default: {
    create: vi.fn(),
    updateMany: vi.fn(),
  },
}));

vi.mock("../models/Session.js", () => ({ default: { updateMany: vi.fn() } }));

vi.mock("../utils/password.js", () => ({
  hashPassword: vi.fn(),
}));

vi.mock("../services/auditLogService.js", () => ({ writeAuditEvent: vi.fn().mockResolvedValue(true) }));
vi.mock("../models/AuditOutbox.js", () => ({ default: { create: vi.fn().mockResolvedValue([{}]) } }));



vi.spyOn(mongoose, "startSession");

describe("updateSchoolStatus controller", () => {
  beforeEach(() => {
    const session = {
      withTransaction: vi.fn(async (callback) => callback()),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    mongoose.startSession.mockResolvedValue(session);
  });

  it("does not allow a manual override of billing suspension", async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    Tenant.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: schoolId,
          name: "Billing Suspended School",
          status: "suspended",
          subscriptionSuspendedAt: new Date("2026-11-20T00:00:00.000Z"),
        }),
      }),
    });

    await updateSchoolStatus({
      params: { schoolId: String(schoolId) },
      body: { status: "active" },
      auth: { userId: new mongoose.Types.ObjectId() },
    }, res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(Tenant.findOneAndUpdate).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });


  it("requires a reason before suspending a school", async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    Tenant.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ _id: schoolId, name: "Active School", status: "active" }),
      }),
    });
    await updateSchoolStatus({ params: { schoolId: String(schoolId) }, body: { status: "suspended" } }, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/suspension reason/i) }));
    expect(next).not.toHaveBeenCalled();
  });

  it("stores the suspension reason, timestamp and responsible administrator", async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const actorId = new mongoose.Types.ObjectId();
    const school = { _id: schoolId, name: "Active School", status: "active" };
    const updatedSchool = { ...school, status: "suspended", suspensionReason: "Outstanding compliance documentation" };
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    Tenant.findById.mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(school) }) });
    Tenant.findOneAndUpdate.mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(updatedSchool) }) });
    Session.updateMany.mockResolvedValue({ modifiedCount: 1 });

    await updateSchoolStatus({
      params: { schoolId: String(schoolId) },
      body: { status: "suspended", reason: "  Outstanding compliance documentation  " },
      auth: { userId: actorId },
    }, res, next);

    const update = Tenant.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set).toEqual({ status: "suspended", subscriptionSuspendedAt: null, suspensionReason: "Outstanding compliance documentation" });
    expect(update.$push.suspensionHistory).toEqual(expect.objectContaining({
      reason: "Outstanding compliance documentation", suspendedBy: actorId, suspendedAt: expect.any(Date),
    }));
    expect(Session.updateMany).toHaveBeenCalledWith(
      { tenantId: schoolId, revokedAt: null }, { $set: { revokedAt: expect.any(Date) } }, { session: expect.any(Object) },
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });
  it("activates a pending school and its pending school administrators in one transaction", async () => {
    const schoolId = new mongoose.Types.ObjectId();
    const school = {
      _id: schoolId,
      name: "Pending School",
      slug: "pending-school",
      status: "pending",
    };
    const updatedSchool = { ...school, status: "active" };
    const session = {
      withTransaction: vi.fn(async (callback) => callback()),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    const next = vi.fn();
    const req = {
      params: { schoolId: String(schoolId) },
      body: { status: "active" },
      auth: { userId: new mongoose.Types.ObjectId(), role: "platform_admin" },
    };

    mongoose.startSession.mockResolvedValue(session);
    Tenant.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(school) }),
    });
    Tenant.findOneAndUpdate.mockReturnValue({
      select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(updatedSchool) }),
    });
    User.updateMany.mockResolvedValue({ modifiedCount: 1 });

    await updateSchoolStatus(req, res, next);

    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(Tenant.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: schoolId, status: "pending", subscriptionSuspendedAt: null },
      { $set: { status: "active", suspensionReason: null, subscriptionSuspendedAt: null } },
      { new: true, runValidators: true, session },
    );
    expect(User.updateMany).toHaveBeenCalledWith(
      { tenantId: schoolId, role: "school_admin", status: "pending" },
      { $set: { status: "active" } },
      { session },
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: { school: expect.objectContaining({ status: "active" }) },
      }),
    );
    expect(next).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });
});

describe("createSchool controller", () => {
  let req;
  let res;
  let next;
  let dbSession;
  let withTransaction;

  const validBody = () => ({
    school: {
      name: "Test School",
      slug: "test-school",
      contactEmail: "school@example.com",
      timezone: "Asia/Kolkata",
    },
    admin: {
      firstName: "School",
      lastName: "Administrator",
      email: "admin@example.com",
      password: "StrongPassword123",
    },
  });

  vi.spyOn(mongoose, "startSession").mockResolvedValue(dbSession);

  beforeEach(() => {
    vi.clearAllMocks();

    req = { body: validBody(), auth: { userId: new mongoose.Types.ObjectId(), role: "platform_admin" } };

    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    next = vi.fn();

    withTransaction = vi.fn(async (callback) => callback());

    dbSession = {
      withTransaction,
      endSession: vi.fn().mockResolvedValue(undefined),
    };

    mongoose.startSession.mockResolvedValue(dbSession);

    hashPassword.mockResolvedValue("hashed-password");

    Tenant.create.mockImplementation(async ([school]) => [
      {
        _id: new mongoose.Types.ObjectId(),
        ...school,
      },
    ]);

    User.create.mockImplementation(async ([admin]) => [
      {
        _id: new mongoose.Types.ObjectId(),
        ...admin,
      },
    ]);
  });

  it("creates a school and administrator in a transaction", async () => {
    await createSchool(req, res, next);

    expect(hashPassword).toHaveBeenCalledWith("StrongPassword123");
    expect(withTransaction).toHaveBeenCalledOnce();
    expect(Tenant.create).toHaveBeenCalledOnce();
    expect(User.create).toHaveBeenCalledOnce();

    expect(Tenant.create.mock.calls[0][1]).toEqual({
      session: dbSession,
    });
    expect(User.create.mock.calls[0][1]).toEqual({
      session: dbSession,
    });
    expect(writeAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: req.auth.userId,
        actorRole: "platform_admin",
        targetTenantId: expect.any(mongoose.Types.ObjectId),
        action: "SCHOOL_CREATED",
        changedFields: ["name", "slug", "contactEmail", "timezone", "status"],
        newValue: "pending",
      }),
      { session: dbSession },
    );

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        message: "School and school administrator created successfully",
        data: expect.objectContaining({
          school: expect.objectContaining({
            name: "Test School",
            slug: "test-school",
            status: "pending",
          }),
          admin: expect.objectContaining({
            firstName: "School",
            email: "admin@example.com",
            role: "school_admin",
            status: "pending",
          }),
        }),
      }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(dbSession.endSession).toHaveBeenCalledOnce();
  });

  it("persists validated branding and login presentation during tenant provisioning", async () => {
    req.body.branding = { primaryColor: "#2563EB", accentColor: "#F59E0B", tagline: "Learning together" };
    req.body.login = { welcomeTitle: "Welcome", layout: "centered", showSchoolLogo: true };
    await createSchool(req, res, next);
    expect(Tenant.create.mock.calls[0][0][0]).toEqual(expect.objectContaining({
      branding: expect.objectContaining({ primaryColor: "#2563EB", accentColor: "#F59E0B", tagline: "Learning together" }),
      login: expect.objectContaining({ welcomeTitle: "Welcome", layout: "centered", showSchoolLogo: true }),
    }));
    expect(writeAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      changedFields: expect.arrayContaining(["branding.primaryColor", "branding.accentColor", "login.welcomeTitle", "login.layout"]),
    }), { session: dbSession });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects invalid tenant presentation before creating school or administrator", async () => {
    req.body.login = { layout: "unsupported" };
    await createSchool(req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(Tenant.create).not.toHaveBeenCalled();
    expect(User.create).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("creates both the school and its administrator as pending until platform-admin activation", async () => {
    await createSchool(req, res, next);

    expect(Tenant.create.mock.calls[0][0][0].status).toBe("pending");
    expect(User.create.mock.calls[0][0][0].status).toBe("pending");
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          school: expect.objectContaining({ status: "pending" }),
          admin: expect.objectContaining({ status: "pending" }),
        }),
      }),
    );
  });

  it("normalizes school and administrator fields", async () => {
    req.body.school.name = "  Test School  ";
    req.body.school.slug = "  TEST-SCHOOL  ";
    req.body.school.contactEmail = "  SCHOOL@EXAMPLE.COM  ";
    req.body.admin.firstName = "  School  ";
    req.body.admin.email = "  ADMIN@EXAMPLE.COM  ";

    await createSchool(req, res, next);

    expect(Tenant.create.mock.calls[0][0][0]).toEqual(
      expect.objectContaining({
        name: "Test School",
        slug: "test-school",
        contactEmail: "school@example.com",
      }),
    );

    expect(User.create.mock.calls[0][0][0]).toEqual(
      expect.objectContaining({
        firstName: "School",
        email: "admin@example.com",
        passwordHash: "hashed-password",
      }),
    );
  });

  it("uses the default timezone when none is supplied", async () => {
    delete req.body.school.timezone;

    await createSchool(req, res, next);

    expect(Tenant.create.mock.calls[0][0][0].timezone).toBe(
      "Asia/Kolkata",
    );
  });

  it.each([
    ["missing body", undefined],
    ["null body", null],
    ["missing school", { admin: validBody().admin }],
    ["school is an array", { school: [], admin: validBody().admin }],
    ["missing administrator", { school: validBody().school }],
    ["administrator is an array", { school: validBody().school, admin: [] }],
  ])("rejects invalid request structure: %s", async (_label, body) => {
    req.body = body;

    await createSchool(req, res, next);
    
   
    expect(next).toHaveBeenCalledWith(
    expect.objectContaining({
        statusCode: 400,
        message: "Provide school and admin details",
    }),
    );
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();

    expect(hashPassword).not.toHaveBeenCalled();
    expect(Tenant.create).not.toHaveBeenCalled();
    expect(User.create).not.toHaveBeenCalled();
    expect(dbSession.endSession).not.toHaveBeenCalled();
  });

  it.each([
    ["empty school name", { name: "   " }, "School name is required and must not exceed 150 characters"],
    ["school name too long", { name: "S".repeat(151) }, "School name is required and must not exceed 150 characters"],
    ["invalid slug", { slug: "Bad Slug" }, "Slug must contain lowercase letters, numbers, and single hyphens"],
    ["slug too long", { slug: "a".repeat(81) }, "Slug must contain lowercase letters, numbers, and single hyphens"],
    ["invalid contact email", { contactEmail: "not-an-email" }, "Provide a valid school contact email"],
    ["empty timezone", { timezone: "   " }, "Provide a valid timezone"],
    ["unknown timezone", { timezone: "Mars/Olympus_Mons" }, "Provide a valid timezone"],
    ["first name missing", { adminFirstName: "   " }, "Administrator first name is required and must not exceed 80 characters"],
    ["last name too long", { adminLastName: "L".repeat(81) }, "Administrator last name must not exceed 80 characters"],
    ["invalid administrator email", { adminEmail: "bad-email" }, "Provide a valid administrator email"],
    ["password too short", { password: "short" }, "Administrator password must contain at least 8 characters"],
    ["password missing", { password: undefined }, "Administrator password must contain at least 8 characters"],
    ["password is not a string", { password: 12345678 }, "Administrator password must contain at least 8 characters"],
    ["school name is not a string", { name: 123 }, "School name is required and must not exceed 150 characters"],
    ["slug is not a string", { slug: 123 }, "Slug must contain lowercase letters, numbers, and single hyphens"],
    ["first name is not a string", { adminFirstName: 123 }, "Administrator first name is required and must not exceed 80 characters"],
    ["administrator email is not a string", { adminEmail: 123 }, "Provide a valid administrator email"],
  ])("validates input: %s", async (_label, changes, message) => {
    if ("name" in changes) req.body.school.name = changes.name;
    if ("slug" in changes) req.body.school.slug = changes.slug;
    if ("contactEmail" in changes) req.body.school.contactEmail = changes.contactEmail;
    if ("timezone" in changes) req.body.school.timezone = changes.timezone;
    if ("adminFirstName" in changes) req.body.admin.firstName = changes.adminFirstName;
    if ("adminLastName" in changes) req.body.admin.lastName = changes.adminLastName;
    if ("adminEmail" in changes) req.body.admin.email = changes.adminEmail;
    if ("password" in changes) req.body.admin.password = changes.password;

    await createSchool(req, res, next);

   
    expect(next).toHaveBeenCalledWith(
    expect.objectContaining({
        statusCode: 400,
        message,
    }),
    );
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();

    expect(hashPassword).not.toHaveBeenCalled();
    expect(Tenant.create).not.toHaveBeenCalled();
    expect(User.create).not.toHaveBeenCalled();
  });

  it("returns 409 when a duplicate key error occurs", async () => {
    Tenant.create.mockRejectedValue(
      Object.assign(new Error("Duplicate key"), { code: 11000 }),
    );

    await createSchool(req, res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message:
        "A school with this slug or an administrator with this email already exists in the school",
    });
    expect(dbSession.endSession).toHaveBeenCalledOnce();
  });

  it("returns 400 for a Mongoose validation error", async () => {
    Tenant.create.mockRejectedValue(
      Object.assign(new Error("Invalid model"), {
        name: "ValidationError",
      }),
    );

    await createSchool(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "One or more school or administrator fields are invalid",
    });
    expect(dbSession.endSession).toHaveBeenCalledOnce();
  });

  it("passes unexpected errors to next", async () => {
    Tenant.create.mockRejectedValue(new Error("Unexpected failure"));

    await createSchool(req, res, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Unexpected failure" }),
    );
    expect(dbSession.endSession).toHaveBeenCalledOnce();
  });

  it("forwards administrator creation failures and always ends the transaction session", async () => {
    const error = new Error("Administrator creation failed");
    User.create.mockRejectedValue(error);

    await createSchool(req, res, next);

    expect(withTransaction).toHaveBeenCalledOnce();
    expect(Tenant.create).toHaveBeenCalledOnce();
    expect(User.create).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
    expect(dbSession.endSession).toHaveBeenCalledOnce();
  });

  it("passes transaction failures to next and ends the session", async () => {
    withTransaction.mockRejectedValue(new Error("Transaction failed"));

    await createSchool(req, res, next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Transaction failed" }),
    );
    expect(dbSession.endSession).toHaveBeenCalledOnce();
  });

 
it("rejects passwords exceeding 72 UTF-8 bytes", async () => {
  req.body.admin.password = "é".repeat(37);

  await createSchool(req, res, next);

  expect(next).toHaveBeenCalledWith(
    expect.objectContaining({
      statusCode: 400,
      message: "Administrator password must not exceed 72 UTF-8 bytes",
    }),
  );

  expect(res.status).not.toHaveBeenCalled();
  expect(res.json).not.toHaveBeenCalled();
  expect(hashPassword).not.toHaveBeenCalled();
  expect(Tenant.create).not.toHaveBeenCalled();
  expect(User.create).not.toHaveBeenCalled();
  expect(mongoose.startSession).not.toHaveBeenCalled();
});

it("passes password hashing failures to next", async () => {
  hashPassword.mockRejectedValue(new Error("Password hashing failed"));

  await createSchool(req, res, next);

  expect(next).toHaveBeenCalledWith(
    expect.objectContaining({ message: "Password hashing failed" }),
  );
  expect(mongoose.startSession).not.toHaveBeenCalled();
  expect(Tenant.create).not.toHaveBeenCalled();
  expect(dbSession.endSession).not.toHaveBeenCalled();
});

it("passes session creation failures to next", async () => {
  mongoose.startSession.mockRejectedValue(
    new Error("Session creation failed"),
  );

  await createSchool(req, res, next);

  expect(next).toHaveBeenCalledWith(
    expect.objectContaining({ message: "Session creation failed" }),
  );
  expect(Tenant.create).not.toHaveBeenCalled();
  expect(User.create).not.toHaveBeenCalled();
  expect(dbSession.endSession).not.toHaveBeenCalled();
});
it("uses fallbacks for non-string optional fields", async () => {
  req.body.school.contactEmail = 123;
  req.body.school.timezone = 123;
  req.body.admin.lastName = 123;

  await createSchool(req, res, next);

  expect(res.status).toHaveBeenCalledWith(201);

  expect(Tenant.create.mock.calls[0][0][0]).toEqual(
    expect.objectContaining({
      contactEmail: null,
      timezone: "Asia/Kolkata",
    }),
  );

  expect(User.create.mock.calls[0][0][0]).toEqual(
    expect.objectContaining({
      lastName: "",
    }),
  );

  expect(next).not.toHaveBeenCalled();
});
});
