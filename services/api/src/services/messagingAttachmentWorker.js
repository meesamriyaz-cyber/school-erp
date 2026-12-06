import { processPendingAttachmentScans } from "./messagingAttachmentService.js";
import { maintainMessagingAttachments } from "./messagingAttachmentMaintenance.js";
import {
  markWorkerStarted, markWorkerHeartbeat, markWorkerCycleStarted,
  markWorkerCycleSucceeded, markWorkerCycleFailed, markWorkerStopped,
} from "./workerHealth.js";

let timer = null;
let maintenanceTimer = null;
let running = false;
let maintenanceRunning = false;

export async function runAttachmentScanCycle() {
  if (running) return { processed: 0, skipped: true };
  running = true;
  markWorkerCycleStarted("attachmentScan");
  try {
    markWorkerHeartbeat("attachmentScan");
    const result = await processPendingAttachmentScans({ batchSize: 10 });
    if (result.failed > 0) markWorkerCycleFailed("attachmentScan", new Error("One or more attachment scans failed"));
    else markWorkerCycleSucceeded("attachmentScan", result.processed || 0);
    return result;
  } catch (error) {
    markWorkerCycleFailed("attachmentScan", error);
    throw error;
  } finally {
    running = false;
  }
}

export async function runAttachmentMaintenanceCycle() {
  if (maintenanceRunning) return { processed: 0, skipped: true };
  maintenanceRunning = true;
  markWorkerCycleStarted("attachmentMaintenance");
  try {
    markWorkerHeartbeat("attachmentMaintenance");
    const result = await maintainMessagingAttachments({ batchSize: 50 });
    markWorkerCycleSucceeded("attachmentMaintenance", result?.processed || 0);
    return result;
  } catch (error) {
    markWorkerCycleFailed("attachmentMaintenance", error);
    throw error;
  } finally {
    maintenanceRunning = false;
  }
}

export function startAttachmentScanWorker() {
  if (timer) return;
  markWorkerStarted("attachmentScan");
  markWorkerStarted("attachmentMaintenance");
  void runAttachmentScanCycle().catch((error) => console.error("Attachment scan worker:", error.message));
  void runAttachmentMaintenanceCycle().catch((error) => console.error("Attachment maintenance:", error.message));
  timer = setInterval(() => void runAttachmentScanCycle().catch((error) => console.error("Attachment scan worker:", error.message)), 5000);
  timer.unref?.();
  maintenanceTimer = setInterval(() => void runAttachmentMaintenanceCycle().catch((error) => console.error("Attachment maintenance:", error.message)), 15 * 60 * 1000);
  maintenanceTimer.unref?.();
}

export async function stopAttachmentScanWorker() {
  if (timer) clearInterval(timer);
  timer = null;
  if (maintenanceTimer) clearInterval(maintenanceTimer);
  maintenanceTimer = null;
  while (running || maintenanceRunning) await new Promise((resolve) => setTimeout(resolve, 25));
  markWorkerStopped("attachmentScan");
  markWorkerStopped("attachmentMaintenance");
}
