import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";

const ROOT = path.resolve(process.env.MESSAGING_EXPORT_ROOT || "/var/lib/school-erp/messaging-exports");

function resolveKey(key) {
  if (typeof key !== "string" || !/^[a-f0-9]{24}\/[a-f0-9]{24}(?:-[a-f0-9-]{36})?\.(jsonl|tmp)$/i.test(key)) {
    throw new Error("Invalid private export key");
  }
  const target = path.resolve(ROOT, key);
  if (!target.startsWith(ROOT + path.sep)) throw new Error("Invalid export path");
  return target;
}

export function createExportStorageKeys(tenantId, exportId, token) {
  if (typeof token !== "string" || !/^[a-f0-9-]{36}$/i.test(token)) throw new Error("Invalid export token");
  const base = String(tenantId) + "/" + String(exportId) + "-" + token;
  return { temporary: base + ".tmp", final: base + ".jsonl" };
}

export async function writePrivateExport(key, writeContent) {
  const target = resolveKey(key);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const stream = createWriteStream(target, { flags: "wx", mode: 0o600 });
  try {
    await writeContent(async (value) => {
      if (!stream.write(value)) await once(stream, "drain");
    });
    stream.end();
    await once(stream, "finish");
  } catch (error) {
    stream.destroy();
    await deletePrivateExport(key).catch(() => {});
    throw error;
  }
}

export async function finalizePrivateExport(temporaryKey, finalKey) {
  await rename(resolveKey(temporaryKey), resolveKey(finalKey));
}

export function openPrivateExport(key) {
  return createReadStream(resolveKey(key));
}

export async function deletePrivateExport(key) {
  if (!key) return;
  try { await unlink(resolveKey(key)); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}
