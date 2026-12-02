import { vi } from "vitest";

vi.mock("../middleware/authenticate.js", () => ({
  default: (_req, _res, next) => next(),
}));
vi.mock("../middleware/requireActiveTenant.js", () => ({
  default: (_req, _res, next) => next(),
}));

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

  it("denies platform administrators on every unified school messaging route", () => {
    const unifiedRoutes = router.stack.filter(
      (layer) => layer.route && String(layer.route.path).startsWith("/unified/"),
    );
    expect(unifiedRoutes.length).toBeGreaterThan(0);
    for (const route of unifiedRoutes) {
      const authorize = route.route.stack[0].handle;
      const response = {
        statusCode: 200,
        payload: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.payload = payload; return this; },
      };
      let nextCalled = false;
      authorize({ auth: { role: "platform_admin" } }, response, () => { nextCalled = true; });
      expect(response.statusCode).toBe(403);
      expect(nextCalled).toBe(false);
    }
  });
});
