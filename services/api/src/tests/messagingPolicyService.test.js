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

  it("leaves group posting permissions to active membership authorization", () => {
    const restricted = { settings: { onlyAdminsCanPost: true } };
    // This policy evaluator has no membership type. The message service applies
    // owner/moderator/member rules using the sender's active group membership.
    expect(assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation: restricted,
    })).toBe(true);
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
    expectPolicyCode(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation, policy,
      now: new Date("2026-12-03T16:00:00.000Z"),
    }), "MESSAGING_POLICY_BLOCKED");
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
    expectPolicyCode(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation, policy,
      now: new Date("2026-12-03T12:00:00.000Z"),
    }), "MESSAGING_POLICY_BLOCKED");
  });

  it("applies permitted-hours restrictions to edit and delete while admin-only posting remains send-specific", () => {
    const restricted = {
      permittedHoursEnabled: true, permittedStartTime: "07:00",
      permittedEndTime: "20:00", timezone: "UTC",
    };
    const outsideHours = new Date("2026-12-03T22:00:00.000Z");
    for (const action of ["edit", "delete"]) {
      expectPolicyCode(() => assertMessagingPolicy({
        action, actorRole: "teacher", conversation, policy: restricted, now: outsideHours,
      }), "MESSAGING_POLICY_BLOCKED");
    }
    expect(assertMessagingPolicy({
      action: "delete", actorRole: "teacher",
      conversation: { settings: { onlyAdminsCanPost: true } },
    })).toBe(true);
  });

  it("allows a configured all-day permitted-hours window", () => {
    expect(assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: {
        permittedHoursEnabled: true, permittedStartTime: "00:00",
        permittedEndTime: "00:00", timezone: "UTC",
      },
      now: new Date("2026-12-03T23:59:00.000Z"),
    })).toBe(true);
  });

  it("fails closed when permitted-hours timezone or clock configuration is invalid", () => {
    expectPolicyCode(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { permittedHoursEnabled: true, permittedStartTime: "07:00", permittedEndTime: "20:00" },
    }), "MESSAGING_POLICY_CONFIGURATION_INVALID");
    expectPolicyCode(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { permittedHoursEnabled: true, permittedStartTime: "25:00", permittedEndTime: "20:00", timezone: "UTC" },
    }), "MESSAGING_POLICY_CONFIGURATION_INVALID");
    expectPolicyCode(() => assertMessagingPolicy({
      action: "send", actorRole: "teacher", conversation,
      policy: { permittedHoursEnabled: true, permittedStartTime: "07:00", permittedEndTime: "20:00", timezone: "Not/AZone" },
    }), "MESSAGING_POLICY_CONFIGURATION_INVALID");
  });
});
