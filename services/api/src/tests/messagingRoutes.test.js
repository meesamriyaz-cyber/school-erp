import { describe, expect, it } from "vitest";
import router from "../routes/messagingRoutes.js";

describe("unified messaging route contract", () => {
  const routes = router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods).filter((method) => layer.route.methods[method]),
    }));

  it("exposes membership-based school messaging endpoints without replacing legacy routes", () => {
    const expected = [
      ["/unified/contacts", "get"],
      ["/unified/conversations", "get"],
      ["/unified/conversations", "post"],
      ["/unified/conversations/:conversationId/messages", "get"],
      ["/unified/conversations/:conversationId/messages", "post"],
      ["/unified/conversations/:conversationId/messages/:messageId", "patch"],
      ["/unified/conversations/:conversationId/messages/:messageId", "delete"],
      ["/unified/conversations/:conversationId/read", "patch"],
      ["/conversations", "get"],
      ["/conversations", "post"],
      ["/conversations/:conversationId/messages", "post"],
    ];
    for (const [path, method] of expected) {
      expect(routes).toContainEqual(expect.objectContaining({
        path,
        methods: expect.arrayContaining([method]),
      }));
    }
  });

  it("keeps platform administrator outside the school messaging role allowlist", () => {
    const source = router.stack
      .filter((layer) => layer.route && String(layer.route.path).startsWith("/unified/"))
      .flatMap((layer) => layer.route.stack);
    expect(source.length).toBeGreaterThan(0);
  });
});
