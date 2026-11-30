import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import { createLoginRateLimiters } from "../middleware/loginRateLimit.js";

const startTestServer = async ({ accountLimit = 2, ipLimit = 20 } = {}) => {
  const app = express();
  app.use(express.json());
  const { ipLimiter, accountLimiter } = createLoginRateLimiters({
    windowMs: 60_000,
    accountLimit,
    ipLimit,
  });
  app.post("/login", ipLimiter, accountLimiter, (_req, res) => {
    res.status(401).json({ success: false, message: "Invalid credentials" });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}/login`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
};

const attempt = (url, { tenantSlug, email = "admin@example.test" }) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(tenantSlug ? { tenantSlug } : {}),
      email,
      password: "incorrect-password",
    }),
  });

describe("workspace-aware login rate limits", () => {
  let server;

  afterEach(async () => {
    if (server) {
      await server.close();
      server = undefined;
    }
  });

  it("isolates failed-attempt counters by school and platform workspace", async () => {
    server = await startTestServer({ accountLimit: 2, ipLimit: 20 });

    expect((await attempt(server.url, { tenantSlug: "green-valley" })).status).toBe(401);
    expect((await attempt(server.url, { tenantSlug: "green-valley" })).status).toBe(401);
    expect((await attempt(server.url, { tenantSlug: "green-valley" })).status).toBe(429);

    // Same email, different tenant: a separate account bucket.
    expect((await attempt(server.url, { tenantSlug: "payam-education" })).status).toBe(401);

    // Platform administrator namespace is independent of school namespaces.
    expect((await attempt(server.url, {})).status).toBe(401);
  });

  it("retains a shared IP-level ceiling across different workspaces and accounts", async () => {
    server = await startTestServer({ accountLimit: 10, ipLimit: 3 });

    expect((await attempt(server.url, { tenantSlug: "green-valley", email: "one@example.test" })).status).toBe(401);
    expect((await attempt(server.url, { tenantSlug: "payam-education", email: "two@example.test" })).status).toBe(401);
    expect((await attempt(server.url, { email: "platform@example.test" })).status).toBe(401);
    expect((await attempt(server.url, { tenantSlug: "another-school", email: "four@example.test" })).status).toBe(429);
  });

  it("normalizes school slugs and email addresses before counting failures", async () => {
    server = await startTestServer({ accountLimit: 2, ipLimit: 20 });

    expect((await attempt(server.url, { tenantSlug: " Green-Valley ", email: "ADMIN@EXAMPLE.TEST" })).status).toBe(401);
    expect((await attempt(server.url, { tenantSlug: "green-valley", email: "admin@example.test" })).status).toBe(401);
    expect((await attempt(server.url, { tenantSlug: "GREEN-VALLEY", email: " Admin@Example.Test " })).status).toBe(429);
  });
});
