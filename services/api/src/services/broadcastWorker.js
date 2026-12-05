import { processDueBroadcasts } from "./broadcastService.js";
import {
  markWorkerStarted, markWorkerHeartbeat, markWorkerCycleStarted,
  markWorkerCycleSucceeded, markWorkerCycleFailed, markWorkerStopped,
} from "./workerHealth.js";

const INTERVAL = 5000;
let timer = null;
let running = false;

export async function processBroadcastQueue() {
  if (running) return { processed: 0, skipped: true };
  running = true;
  markWorkerCycleStarted("broadcastDispatch");
  try {
    markWorkerHeartbeat("broadcastDispatch");
    const result = await processDueBroadcasts({ limit: 5 });
    markWorkerCycleSucceeded("broadcastDispatch", result.processed || 0);
    return result;
  } catch (error) {
    markWorkerCycleFailed("broadcastDispatch", error);
    throw error;
  } finally {
    running = false;
  }
}

export function startBroadcastWorker() {
  if (timer) return;
  markWorkerStarted("broadcastDispatch");
  void processBroadcastQueue().catch((error) => console.error("Broadcast worker failed", error.message));
  timer = setInterval(() => {
    void processBroadcastQueue().catch((error) => console.error("Broadcast worker failed", error.message));
  }, INTERVAL);
  timer.unref?.();
}

export async function stopBroadcastWorker() {
  if (timer) clearInterval(timer);
  timer = null;
  while (running) await new Promise((resolve) => setTimeout(resolve, 25));
  markWorkerStopped("broadcastDispatch");
}
