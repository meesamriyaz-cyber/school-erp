const fail = (message) => { throw new Error(message); };

export function parseSeedArgs(args) {
  const result = { profile: "all", dryRun: false, clean: false };
  for (const arg of args) {
    if (arg === "--dry-run") result.dryRun = true;
    else if (arg === "--clean") result.clean = true;
    else if (arg.startsWith("--profile=")) result.profile = arg.slice(10);
    else fail(`Unknown argument: ${arg}`);
  }
  if (result.clean && args.some((arg) => arg.startsWith("--profile="))) fail("--clean cannot be combined with --profile.");
  if (result.profile !== "all" && !["small", "medium", "large"].includes(result.profile)) {
    fail("Profile must be small, medium, large, or all.");
  }
  return result;
}

export function assertSafeSeedTarget({ nodeEnv, uri }) {
  if (nodeEnv !== "test") fail("Demo seeding is permitted only when NODE_ENV=test.");
  if (!uri || !/^mongodb(?:\\+srv)?:\\/\\//.test(uri)) fail("MONGO_TEST_URI must be configured.");
  const rest = uri.slice(uri.indexOf("://") + 3);
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd < 0 ? rest : rest.slice(0, authorityEnd);
  const path = authorityEnd < 0 ? "" : rest.slice(authorityEnd);
  const host = authority.slice(authority.lastIndexOf("@") + 1).split(",")[0].toLowerCase();
  const database = decodeURIComponent(path.split(/[?#]/, 1)[0].replace(/^\\/+/, "").split("/")[0] || "");
  if (!host || !/test/i.test(database)) fail("Refusing to seed: database name must explicitly contain 'test'.");
  if (/(^|\\.)localhost(?::|$)/.test(host) || /^(127\\.|\\[::1\\])/.test(host)) return { host, database, kind: "local-test" };
  if (host.endsWith(".mongodb.net")) return { host, database, kind: "atlas-test" };
  fail("Refusing to seed an unrecognised MongoDB host. Use local MongoDB or MongoDB Atlas.");
}
