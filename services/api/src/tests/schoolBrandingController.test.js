import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  withAuditTransaction: vi.fn(),
  writeAuditEvent: vi.fn(),
}));
vi.mock("../models/Tenant.js", () => ({ default: { findOne: mocks.findOne, findOneAndUpdate: mocks.findOneAndUpdate } }));
vi.mock("../services/auditLogService.js", () => ({
  withAuditTransaction: mocks.withAuditTransaction,
  writeAuditEvent: mocks.writeAuditEvent,
}));
import { getPublicSchoolIdentity, updateSchoolBranding } from "../controllers/schoolBrandingController.js";

const response = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
});

describe("school branding controller", () => {
  let req;
  let res;
  let next;
  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { slug: " TEST-SCHOOL " }, body: {}, tenantId: "tenant-a", auth: { userId: "user-a", role: "school_admin" } };
    res = response();
    next = vi.fn();
  });

  it("returns only the public identity of an active school", async () => {
    mocks.findOne.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({ name: "Test School", slug: "test-school", branding: { primaryColor: "#123456" } }),
    });
    await getPublicSchoolIdentity(req, res, next);
    expect(mocks.findOne).toHaveBeenCalledWith({ slug: "test-school", status: "active" });
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { school: { name: "Test School", slug: "test-school", branding: {
        logoUrl: null, loginHeroUrl: null, campusPhotoUrls: [], primaryColor: "#123456", secondaryColor: null, accentColor: null, backgroundColor: null, surfaceColor: null, textColor: null, tagline: null,
      }, login: { welcomeTitle: null, welcomeMessage: null, layout: "split", showSchoolLogo: true, showTagline: true } } },
    });
    expect(res.set).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(next).not.toHaveBeenCalled();
  });

  it("does not disclose inactive or unknown schools", async () => {
    mocks.findOne.mockReturnValue({ select: vi.fn().mockReturnThis(), lean: vi.fn().mockResolvedValue(null) });
    await getPublicSchoolIdentity(req, res, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "School not found" });
  });

  it.each([
    ["non-HTTPS logo", { logoUrl: "http://example.test/logo.png" }],
    ["invalid primary color", { primaryColor: "blue" }],
    ["invalid secondary color", { secondaryColor: "red" }],
    ["unknown field", { tenantId: "tenant-b" }],
    ["oversized tagline", { tagline: "x".repeat(121) }],
  ])("rejects %s", async (_label, body) => {
    req.body = body;
    await updateSchoolBranding(req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(mocks.withAuditTransaction).not.toHaveBeenCalled();
  });

  it("updates only the authenticated tenant and writes an audit event transactionally", async () => {
    req.body = { primaryColor: "#abcdef", tagline: "Our school" };
    const school = { _id: "tenant-a", branding: { primaryColor: "#abcdef", tagline: "Our school" } };
    mocks.withAuditTransaction.mockImplementation(async (work) => work("session"));
    mocks.findOneAndUpdate.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(school),
    });
    await updateSchoolBranding(req, res, next);
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: "tenant-a", status: "active" },
      { $set: { "branding.primaryColor": "#abcdef", "branding.tagline": "Our school" } },
      { new: true, runValidators: true, session: "session" },
    );
    expect(mocks.writeAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      actorUserId: "user-a", tenantId: "tenant-a", targetTenantId: "tenant-a",
      action: "SCHOOL_BRANDING_UPDATED",
      changedFields: ["branding.primaryColor", "branding.tagline"],
    }), { session: "session" });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });
});
