export const fail = (message) => { throw new Error(message); };

export function parseSeedArgs(args) {
  const result = { profile: "all", dryRun: false, clean: false };
  for (const arg of args) {
    if (arg === "--dry-run") result.dryRun = true;
    else if (arg === "--clean") result.clean = true;
    else if (arg.startsWith("--profile=")) result.profile = arg.slice(10);
    else fail("Unknown argument: " + arg);
  }
  if (result.clean && args.some((arg) => arg.startsWith("--profile="))) fail("--clean cannot be combined with --profile.");
  if (result.profile !== "all" && !["small", "medium", "large"].includes(result.profile)) {
    fail("Profile must be small, medium, large, or all.");
  }
  return result;
}

export function assertSafeSeedTarget({ nodeEnv, uri }) {
  if (nodeEnv !== "test") fail("Demo seeding is permitted only when NODE_ENV=test.");
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) fail("MONGO_TEST_URI must be configured.");
  const rest = uri.slice(uri.indexOf("://") + 3);
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd < 0 ? rest : rest.slice(0, authorityEnd);
  const path = authorityEnd < 0 ? "" : rest.slice(authorityEnd);
  const hostEntries = authority.slice(authority.lastIndexOf("@") + 1).split(",");
  const hosts = hostEntries.map((entry) => {
    const value = entry.trim();
    if (value.startsWith("[")) {
      const closingBracket = value.indexOf("]");
      return closingBracket > 0 ? value.slice(1, closingBracket).toLowerCase() : "";
    }
    return value.replace(/:\\d+$/, "").toLowerCase().replace(/\\.$/, "");
  });
  const host = hosts.join(",");
  const database = decodeURIComponent(path.split(/[?#]/, 1)[0].replace(/^\\/+/, "").split("/")[0] || "");
  if (!hosts.length || hosts.some((item) => !item) || !/test/i.test(database)) fail("Refusing to seed: database name must explicitly contain 'test'.");
  const isLocalHost = (item) => item === "localhost" || item === "::1" || /^127\\./.test(item);
  if (hosts.every(isLocalHost)) return { host, database, kind: "local-test" };
  if (hosts.every((item) => item.endsWith(".mongodb.net"))) return { host, database, kind: "atlas-test" };
  fail("Refusing to seed an unrecognised MongoDB host. Use local MongoDB or MongoDB Atlas.");
}
