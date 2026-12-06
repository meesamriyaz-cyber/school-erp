import { vi } from "vitest";

vi.mock("../middleware/authenticate.js", () => ({
  default: (req, _res, next) => {
    req.auth = {
      userId: req.headers["x-test-user"] || "507f1f77bcf86cd799439011",
      role: req.headers["x-test-role"] || "teacher",
    };
    next();
  },
}));
vi.mock("../middleware/requireActiveTenant.js", () => ({
  default: (req, _res, next) => {
    req.tenantId = "507f191e810c19729de860ea";
    next();
  },
}));

import express from "express";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import router from "../routes/messagingRoutes.js";
import exportRouter from "../routes/messagingExportRoutes.js";

const app = express();
app.use(express.json());
app.use(router);

let server;
let baseUrl;

beforeAll(async () => {
  server = app.listen(0);
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

describe("unified messaging export route contract", () => {
  const routes = exportRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods).filter((method) => layer.route.methods[method]),
    }));

  it("exposes export listing, creation and download beneath the unified workspace path", () => {
    expect(routes).toContainEqual(expect.objectContaining({
      path: "/unified/conversations/:conversationId/exports",
      methods: expect.arrayContaining(["get"]),
    }));
    expect(routes).toContainEqual(expect.objectContaining({
      path: "/unified/conversations/:conversationId/exports",
      methods: expect.arrayContaining(["post"]),
    }));
    expect(routes).toContainEqual(expect.objectContaining({
      path: "/unified/conversations/:conversationId/exports/:exportId/download",
      methods: expect.arrayContaining(["get"]),
    }));
  });

  it("preserves legacy export listing and creation URLs during the messaging API cutover", () => {
    expect(routes).toContainEqual(expect.objectContaining({
      path: "/conversations/:conversationId/exports",
      methods: expect.arrayContaining(["get"]),
    }));
    expect(routes).toContainEqual(expect.objectContaining({
      path: "/conversations/:conversationId/exports",
      methods: expect.arrayContaining(["post"]),
    }));
  });
});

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
      ["/unified/policy", "get"],
      ["/unified/policy/attachments/me", "get"],
      ["/unified/policy/attachments", "patch"],
      ["/unified/conversations/:conversationId/attachments", "post"],
      ["/unified/conversations/:conversationId/attachments/:attachmentId", "get"],
      ["/unified/conversations/:conversationId/attachments/:attachmentId", "delete"],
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

  it("restricts attachment policy read and write routes to school administrators", () => {
    for (const route of routes.filter((item) => ["/unified/policy", "/unified/policy/attachments"].includes(item.path))) {
      const layer = router.stack.find((entry) => entry.route?.path === route.path && entry.route?.methods[route.methods[0]]);
      const authorize = layer.route.stack[0].handle;
      const response = {
        statusCode: 200, payload: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.payload = payload; return this; },
      };
      let teacherNext = false;
      authorize({ auth: { role: "teacher" } }, response, () => { teacherNext = true; });
      expect(response.statusCode).toBe(403);
      expect(teacherNext).toBe(false);
      let adminNext = false;
      authorize({ auth: { role: "school_admin" } }, response, () => { adminNext = true; });
      expect(adminNext).toBe(true);
    }
  });

  it("allows school messaging roles to read only their own attachment upload permission", () => {
    const route = router.stack.find((entry) => entry.route?.path === "/unified/policy/attachments/me");
    expect(route).toBeDefined();
    const authorize = route.route.stack[0].handle;
    for (const role of ["school_admin", "principal", "teacher", "parent", "student"]) {
      const response = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json() { return this; },
      };
      let nextCalled = false;
      authorize({ auth: { role } }, response, () => { nextCalled = true; });
      expect(nextCalled).toBe(true);
    }
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json() { return this; },
    };
    let platformNext = false;
    authorize({ auth: { role: "platform_admin" } }, response, () => { platformNext = true; });
    expect(response.statusCode).toBe(403);
    expect(platformNext).toBe(false);
  });

  it("handles an authenticated school-role request through Express and rejects tenant spoofing", async () => {
    const response = await fetch(`${baseUrl}/unified/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-role": "teacher" },
      body: JSON.stringify({
        recipientUserId: "507f1f77bcf86cd799439012",
        recipientRole: "accountant",
        tenantId: "507f191e810c19729de860eb",
      }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
  });

  it("rejects platform administrators over HTTP before controller execution", async () => {
    const response = await fetch(`${baseUrl}/unified/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-role": "platform_admin" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ success: false });
  });

  it("validates malformed conversation IDs over HTTP without querying the database", async () => {
    const response = await fetch(`${baseUrl}/unified/conversations/not-an-object-id/messages`, {
      headers: { "x-test-role": "teacher" },
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false, message: "Invalid conversation ID" });
  });
});
