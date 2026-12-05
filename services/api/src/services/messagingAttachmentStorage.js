import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
const ROOT = path.resolve(process.env.MESSAGING_ATTACHMENT_ROOT || "/var/lib/school-erp/messaging-attachments");
export const createOpaqueStorageKey = (tenantId) => String(tenantId) + "/" + randomUUID();
function resolveKey(key) {
  if (typeof key !== "string" || !/^[a-f0-9]{24}\/[0-9a-f-]{36}$/i.test(key)) throw new Error("Invalid private storage key");
  const target = path.resolve(ROOT, key);
  if (!target.startsWith(ROOT + path.sep)) throw new Error("Invalid storage path");
  return target;
}
export async function storePrivateAttachment(key, buffer) {
  const target = resolveKey(key);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await writeFile(target, buffer, { flag: "wx", mode: 0o600 });
  return createHash("sha256").update(buffer).digest("hex");
}
export const readPrivateAttachment = (key) => readFile(resolveKey(key));
export async function deletePrivateAttachment(key) {
  try { await unlink(resolveKey(key)); } catch (error) { if (error.code !== "ENOENT") throw error; }
}
