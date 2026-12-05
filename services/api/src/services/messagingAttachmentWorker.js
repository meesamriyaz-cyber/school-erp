import { processPendingAttachmentScans } from "./messagingAttachmentService.js";
import { maintainMessagingAttachments } from "./messagingAttachmentMaintenance.js";
let timer = null, maintenanceTimer = null, running = false, maintenanceRunning = false;
export async function runAttachmentScanCycle() {
  if (running) return { processed: 0, skipped: true };
  running = true;
  try { return await processPendingAttachmentScans({ batchSize: 10 }); }
  finally { running = false; }
}
export async function runAttachmentMaintenanceCycle() {
  if (maintenanceRunning) return;
  maintenanceRunning = true;
  try { await maintainMessagingAttachments({ batchSize: 50 }); }
  finally { maintenanceRunning = false; }
}
export function startAttachmentScanWorker() {
  if (timer) return;
  void runAttachmentScanCycle().catch((error) => console.error("Attachment scan worker:", error.message));
  timer = setInterval(() => void runAttachmentScanCycle().catch((error) => console.error("Attachment scan worker:", error.message)), 5000);
  timer.unref?.();
  maintenanceTimer = setInterval(() => void runAttachmentMaintenanceCycle().catch((error) => console.error("Attachment maintenance:", error.message)), 15 * 60 * 1000);
  maintenanceTimer.unref?.();
}
export async function stopAttachmentScanWorker() {
  if (timer) clearInterval(timer); timer = null;
  if (maintenanceTimer) clearInterval(maintenanceTimer); maintenanceTimer = null;
  while (running || maintenanceRunning) await new Promise((resolve) => setTimeout(resolve, 25));
}
