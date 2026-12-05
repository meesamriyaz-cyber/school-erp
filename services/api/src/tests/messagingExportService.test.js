import { describe, expect, it } from "vitest";
import {
  EXPORT_MAX_MESSAGES, EXPORT_MAX_RANGE_DAYS, EXPORT_TTL_MS, validateExportRange,
} from "../services/messagingExportService.js";

describe("secure conversation export contracts", () => {
  it("accepts a bounded increasing date range", () => {
    const range = validateExportRange("2026-01-01T00:00:00.000Z", "2026-03-31T00:00:00.000Z");
    expect(range.start.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-03-31T00:00:00.000Z");
  });

  it("rejects missing, invalid, reversed and overlong date ranges", () => {
    for (const [start, end] of [
      [null, "2026-01-02"], ["bad", "2026-01-02"],
      ["2026-01-03", "2026-01-02"],
      ["2026-01-01", "2026-04-02"],
    ]) expect(() => validateExportRange(start, end)).toThrow();
  });

  it("keeps explicit resource and expiry bounds", () => {
    expect(EXPORT_MAX_RANGE_DAYS).toBe(90);
    expect(EXPORT_MAX_MESSAGES).toBe(50000);
    expect(EXPORT_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});
