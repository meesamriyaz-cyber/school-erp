import { getConversationPolicy } from "./messagingAuthorizationService.js";

const ADMIN_ROLES = new Set(["school_admin", "principal"]);

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

function minutesInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    throw failure("MESSAGING_POLICY_CONFIGURATION_INVALID", "School permitted-hours configuration is invalid");
  }
  return hour * 60 + minute;
}

function parseClock(value) {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw failure("MESSAGING_POLICY_CONFIGURATION_INVALID", "School permitted-hours configuration is invalid");
  }
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

export function assertMessagingPolicy({ action, actorRole, conversation, policy = {}, now = new Date() }) {
  if (policy.messagingEnabled === false) {
    throw failure("MESSAGING_POLICY_BLOCKED", "Messaging is disabled by school policy");
  }
  // Group-level posting permissions are enforced by assertCanPostMessage,
  // which has the active membership type (owner/moderator/member). A role-only
  // school-admin check here would incorrectly block class-group teacher owners.
  if (["send", "edit", "delete"].includes(action) && policy.permittedHoursEnabled === true) {
    const timeZone = policy.timezone;
    if (typeof timeZone !== "string" || !timeZone.trim()) {
      throw failure("MESSAGING_POLICY_CONFIGURATION_INVALID", "Set a valid school timezone before enabling permitted messaging hours");
    }
    let currentMinutes;
    try {
      currentMinutes = minutesInTimeZone(now, timeZone);
    } catch (error) {
      if (error.code === "MESSAGING_POLICY_CONFIGURATION_INVALID") throw error;
      throw failure("MESSAGING_POLICY_CONFIGURATION_INVALID", "School timezone is invalid");
    }
    const start = parseClock(policy.permittedStartTime);
    const end = parseClock(policy.permittedEndTime);
    const withinWindow = start === end ? true
      : start < end ? currentMinutes >= start && currentMinutes < end
        : currentMinutes >= start || currentMinutes < end;
    if (!withinWindow) {
      throw failure("MESSAGING_POLICY_BLOCKED", "Messaging is outside the school's permitted hours");
    }
  }
  return true;
}

export async function assertTenantMessagingPolicy({ tenantId, action, actorRole, conversation, session = null, now = new Date() }) {
  const policy = await getConversationPolicy(tenantId, session);
  return assertMessagingPolicy({ action, actorRole, conversation, policy: policy || {}, now });
}

export const messagingPolicyRoles = Object.freeze({ admin: [...ADMIN_ROLES] });
