import { processConversationExportQueue } from "./messagingExportService.js";
let timer = null;
let running = false;

export async function runConversationExportCycle() {
  if (running) return { processed: 0, skipped: true };
  running = true;
  try { return await processConversationExportQueue({ limit: 2 }); }
  finally { running = false; }
}

export function startConversationExportWorker() {
  if (timer) return;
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
}
