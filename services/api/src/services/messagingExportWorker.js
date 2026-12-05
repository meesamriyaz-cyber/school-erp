import { processConversationExportQueue } from "./messagingExportService.js";
import {
  markWorkerStarted, markWorkerHeartbeat, markWorkerCycleStarted,
  markWorkerCycleSucceeded, markWorkerCycleFailed, markWorkerStopped,
} from "./workerHealth.js";

let timer = null;
let running = false;

export async function runConversationExportCycle() {
  if (running) return { processed: 0, skipped: true };
  running = true;
  markWorkerCycleStarted("conversationExport");
  try {
    markWorkerHeartbeat("conversationExport");
    const result = await processConversationExportQueue({ limit: 2 });
    markWorkerCycleSucceeded("conversationExport", result.processed || 0);
    return result;
  } catch (error) {
    markWorkerCycleFailed("conversationExport", error);
    throw error;
  } finally {
    running = false;
  }
}

export function startConversationExportWorker() {
  if (timer) return;
  markWorkerStarted("conversationExport");
  void runConversationExportCycle().catch((error) => console.error("Conversation export worker:", error.message));
  timer = setInterval(() => {
    void runConversationExportCycle().catch((error) => console.error("Conversation export worker:", error.message));
  }, 5000);
  timer.unref?.();
}

export async function stopConversationExportWorker() {
  if (timer) clearInterval(timer);
  timer = null;
  while (running) await new Promise((resolve) => setTimeout(resolve, 25));
  markWorkerStopped("conversationExport");
}
