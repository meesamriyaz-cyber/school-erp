import app from "./app.js";
import env from "./config/env.js";
import { startAuditOutboxWorker, stopAuditOutboxWorker } from "./services/auditLogService.js";
import { startNotificationDeliveryWorker, stopNotificationDeliveryWorker } from "./services/notificationDeliveryService.js";
import { startMessagingEventOutboxWorker, stopMessagingEventOutboxWorker } from "./services/messagingEventOutboxService.js";
import { startTrialExpiryWorker, stopTrialExpiryWorker } from "./services/trialExpiryService.js";
import { startPastDueGraceWorker, stopPastDueGraceWorker } from "./services/pastDueGraceService.js";
import { startAttachmentScanWorker, stopAttachmentScanWorker } from "./services/messagingAttachmentWorker.js";
import { startBroadcastWorker, stopBroadcastWorker } from "./services/broadcastWorker.js";
import { startConversationExportWorker, stopConversationExportWorker } from "./services/messagingExportWorker.js";
import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";

let server;

const startServer = async () => {
  await connectDatabase();
  startAuditOutboxWorker();
  startMessagingEventOutboxWorker();
  startNotificationDeliveryWorker();
  startTrialExpiryWorker();
  startPastDueGraceWorker();
  startAttachmentScanWorker();
  startBroadcastWorker();
  startConversationExportWorker();

  server = app.listen(env.port, () => {
    console.log(
      `School ERP API running on port ${env.port} [${env.nodeEnv}]`
    );
  });
};

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down...`);

  try {
    // Stop accepting new HTTP requests and wait for in-flight handlers to finish.
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }

    // All request handlers have completed; now stop polling and drain the active worker cycle.
    await stopAuditOutboxWorker();
    await stopMessagingEventOutboxWorker();
    await stopNotificationDeliveryWorker();
    await stopTrialExpiryWorker();
    await stopPastDueGraceWorker();
    await stopAttachmentScanWorker();
    await stopBroadcastWorker();
    await stopConversationExportWorker();
    await disconnectDatabase();
    process.exitCode = 0;
  } catch (error) {
    console.error("Shutdown failed:", error.message);
    process.exitCode = 1;
  }
};

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

startServer().catch(async (error) => {
  console.error("Failed to start School ERP API:", error.message);

  try {
    await stopAuditOutboxWorker();
    await stopMessagingEventOutboxWorker();
    await stopNotificationDeliveryWorker();
    await stopTrialExpiryWorker();
    await stopPastDueGraceWorker();
    await stopAttachmentScanWorker();
    await stopBroadcastWorker();
    await stopConversationExportWorker();
    await disconnectDatabase();
  } finally {
    process.exitCode = 1;
  }
});