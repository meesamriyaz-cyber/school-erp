import { describe, expect, it } from "vitest";
import { validateTextMessageInput } from "../services/messagingMessageService.js";

const valid = {
  conversationId: "507f1f77bcf86cd799439011",
  senderUserId: "507f1f77bcf86cd799439012",
  senderRole: "teacher",
  body: "  Hello family  ",
};

describe("messaging text input contract", () => {
  it("normalizes text and preserves a valid client id", () => {
    expect(validateTextMessageInput({ ...valid, clientMessageId: " retry-1 " })).toEqual({
      ...valid,
      body: "Hello family",
      clientMessageId: "retry-1",
      replyToMessageId: null,
    });
  });

  it("accepts only a valid reply target identifier", () => {
    expect(validateTextMessageInput({
      ...valid, replyToMessageId: "507f1f77bcf86cd799439013",
    }).replyToMessageId).toBe("507f1f77bcf86cd799439013");
    expect(() => validateTextMessageInput({ ...valid, replyToMessageId: "not-an-id" }))
      .toThrow("A valid reply target is required");
  });

  it("rejects empty and oversized message bodies", () => {
    expect(() => validateTextMessageInput({ ...valid, body: "   " }))
      .toThrow("Message must contain 1 to 5,000 characters");
    expect(() => validateTextMessageInput({ ...valid, body: "x".repeat(5001) }))
      .toThrow("Message must contain 1 to 5,000 characters");
  });

  it("rejects platform administrators and malformed client ids", () => {
    expect(() => validateTextMessageInput({ ...valid, senderRole: "platform_admin" }))
      .toThrow("Valid school conversation and sender are required");
    expect(() => validateTextMessageInput({ ...valid, clientMessageId: "x".repeat(121) }))
      .toThrow("Client message ID must contain 1 to 120 characters");
  });
});
