import { readFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const configArgument = args.find((argument) => argument === "--config" || argument.startsWith("--config="));
const configIndex = args.indexOf(configArgument);
const configPath = configArgument?.startsWith("--config=") ? configArgument.slice("--config=".length) : configIndex >= 0 ? args[configIndex + 1] : null;
if (!configPath || configPath.startsWith("--")) {
  console.error("Usage: pnpm school:bootstrap -- --config=config/schools/example.json");
  process.exit(1);
}

const absoluteConfigPath = path.resolve(process.cwd(), configPath);
let config;
try {
  config = JSON.parse(await readFile(absoluteConfigPath, "utf8"));
} catch (error) {
  console.error(`Unable to read bootstrap configuration: ${error.message}`);
  process.exit(1);
}

const fail = (message) => { console.error(message); process.exit(1); };
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
if (!isRecord(config) || config.version !== 1 || !isRecord(config.school)) fail("Configuration must use version 1 and include a school object.");
const { name, slug, contactEmail = "", timezone = "Asia/Kolkata" } = config.school;
if (typeof name !== "string" || !name.trim() || name.trim().length > 150) fail("school.name is required (maximum 150 characters).");
if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) fail("school.slug must be a lowercase slug.");
if (typeof timezone !== "string" || !timezone.trim() || timezone.length > 100) fail("school.timezone is invalid.");
try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(); } catch { fail("school.timezone must be a valid IANA timezone."); }
if (contactEmail && (typeof contactEmail !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) fail("school.contactEmail must be a valid email.");

const apiBase = process.env.SCHOOL_BOOTSTRAP_API_URL?.trim();
const platformToken = process.env.SCHOOL_BOOTSTRAP_PLATFORM_TOKEN?.trim();
const requestOrigin = process.env.SCHOOL_BOOTSTRAP_ORIGIN?.trim();
const admin = {
  firstName: process.env.SCHOOL_BOOTSTRAP_ADMIN_FIRST_NAME?.trim(),
  lastName: process.env.SCHOOL_BOOTSTRAP_ADMIN_LAST_NAME?.trim() || "",
  email: process.env.SCHOOL_BOOTSTRAP_ADMIN_EMAIL?.trim(),
  password: process.env.SCHOOL_BOOTSTRAP_ADMIN_PASSWORD,
};
if (!apiBase || !platformToken || !requestOrigin) fail("Set SCHOOL_BOOTSTRAP_API_URL, SCHOOL_BOOTSTRAP_PLATFORM_TOKEN and SCHOOL_BOOTSTRAP_ORIGIN.");
if (!admin.firstName || !admin.email || !admin.password) fail("Set SCHOOL_BOOTSTRAP_ADMIN_FIRST_NAME, SCHOOL_BOOTSTRAP_ADMIN_EMAIL and SCHOOL_BOOTSTRAP_ADMIN_PASSWORD.");
if (admin.password.length < 8 || Buffer.byteLength(admin.password, "utf8") > 72) fail("Bootstrap administrator password must be 8–72 UTF-8 bytes.");
let endpoint;
try {
  const base = new URL(apiBase);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname)))) {
    fail("SCHOOL_BOOTSTRAP_API_URL must be HTTPS (HTTP is permitted only for localhost).");
  }
  endpoint = new URL("/api/v1/platform/schools", base);
} catch {
  fail("SCHOOL_BOOTSTRAP_API_URL must be a valid API origin.");
}

const response = await fetch(endpoint, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    origin: requestOrigin,
    authorization: `Bearer ${platformToken}`,
  },
  body: JSON.stringify({
    school: { name: name.trim(), slug, contactEmail, timezone },
    admin,
    branding: config.branding ?? {},
    login: config.login ?? {},
  }),
});
let payload;
try { payload = await response.json(); } catch { fail(`Bootstrap request failed with HTTP ${response.status}.`); }
if (!response.ok || !payload?.success) {
  fail(payload?.message || `Bootstrap request failed with HTTP ${response.status}.`);
}
console.log(`School ${payload.data.school.slug} created with status ${payload.data.school.status}.`);
console.log("The school remains pending until activated by Platform Admin.");
console.log("Administrator:", payload.data.admin.email);
