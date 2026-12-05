import { describe, expect, it } from "vitest";
import { inspectAttachment, attachmentLimits } from "../services/messagingAttachmentService.js";
describe("messaging attachment validation", () => {
  it("accepts matching PDF, JPEG and PNG signatures", () => {
    expect(inspectAttachment(Buffer.from("%PDF-1.7"), "application/pdf")).toBe("application/pdf");
    expect(inspectAttachment(Buffer.from([255,216,255]), "image/jpeg")).toBe("image/jpeg");
    expect(inspectAttachment(Buffer.from([137,80,78,71,13,10,26,10]), "image/png")).toBe("image/png");
  });
  it("rejects spoofed, unsupported, empty and oversized content", () => {
    expect(() => inspectAttachment(Buffer.from("%PDF-x"), "image/png")).toThrow();
    expect(() => inspectAttachment(Buffer.from("MZ binary"), "application/octet-stream")).toThrow();
    expect(() => inspectAttachment(Buffer.alloc(0))).toThrow();
    expect(() => inspectAttachment(Buffer.alloc(attachmentLimits.maxBytes + 1))).toThrow();
  });
});
