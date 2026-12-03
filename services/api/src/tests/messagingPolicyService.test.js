import { describe, expect, it } from "vitest";
import { assertMessagingPolicy } from "../services/messagingPolicyService.js";

const conversation = { settings: { onlyAdminsCanPost: false } };
const expectPolicyCode = (callback, code) => {
  try { callback(); } catch (error) { expect(error.code).toBe(code); return; }
  throw new Error("Expected policy error " + code);
};

describe("central messaging policy evaluator", () => {
  it("blocks actions when school messaging is disabled", () => {
    expectPolicyCode(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { messagingEnabled: false },
    }), "MESSAGING_POLICY_BLOCKED");
  });

  it("enforces administrator-only posting while preserving administrator access", () => {
    const restricted = { settings: { onlyAdminsCanPost: true } };
    expect(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation: restricted,
    })).toThrow(expect.objectContaining({ code: "MESSAGING_POLICY_BLOCKED" }));
    expect(assertMessagingPolicy({
      action: "send", actorRole: "principal", conversation: restricted,
    })).toBe(true);
    expect(assertMessagingPolicy({
      action: "edit", actorRole: "teacher", conversation: restricted,
    })).toBe(true);
  });

  it("evaluates permitted hours in the configured school timezone", () => {
    const policy = {
      permittedHoursEnabled: true, permittedStartTime: "07:00",
      permittedEndTime: "20:00", timezone: "Asia/Kolkata",
    };
    expect(assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation, policy,
      now: new Date("2026-12-03T04:00:00.000Z"),
    })).toBe(true);
    expect(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation, policy,
      now: new Date("2026-12-03T16:00:00.000Z"),
    })).toThrow(expect.objectContaining({ code: "MESSAGING_POLICY_BLOCKED" }));
  });

  it("supports permitted-hours windows that cross midnight", () => {
    const policy = {
      permittedHoursEnabled: true, permittedStartTime: "20:00",
      permittedEndTime: "07:00", timezone: "UTC",
    };
    expect(assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation, policy,
      now: new Date("2026-12-03T23:00:00.000Z"),
    })).toBe(true);
    expect(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation, policy,
      now: new Date("2026-12-03T12:00:00.000Z"),
    })).toThrow(expect.objectContaining({ code: "MESSAGING_POLICY_BLOCKED" }));
  });

  it("fails closed when permitted-hours timezone or clock configuration is invalid", () => {
    expect(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { permittedHoursEnabled: true, permittedStartTime: "07:00", permittedEndTime: "20:00" },
    }), "MESSAGING_POLICY_CONFIGURATION_INVALID");
    expect(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { permittedHoursEnabled: true, permittedStartTime: "25:00", permittedEndTime: "20:00", timezone: "UTC" },
    })).toThrow(expect.objectContaining({ code: "MESSAGING_POLICY_CONFIGURATION_INVALID" }));
    expect(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { permittedHoursEnabled: true, permittedStartTime: "07:00", permittedEndTime: "20:00", timezone: "Not/AZone" },
    })).toThrow(expect.objectContaining({ code: "MESSAGING_POLICY_CONFIGURATION_INVALID" }));
  });
});
