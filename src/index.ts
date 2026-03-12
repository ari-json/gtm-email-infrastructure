/**
 * GTM Email Infrastructure Toolkit
 *
 * A TypeScript toolkit for managing cold email campaign infrastructure
 * at scale. Handles multi-domain rotation, deliverability monitoring,
 * webhook processing, and reply classification.
 *
 * Usage as library:
 *   import { classifyReply, DomainRotator, DeliverabilityMonitor } from "gtm-email-infrastructure";
 *
 * Usage as server:
 *   npm start (or tsx src/index.ts)
 */

// Re-export all modules
export { classifyReply } from "./reply-classifier.js";
export { DomainRotator } from "./domain-rotation.js";
export type { DomainRotatorOptions } from "./domain-rotation.js";
export { DeliverabilityMonitor } from "./deliverability-monitor.js";
export type { DeliverabilityMonitorOptions } from "./deliverability-monitor.js";
export { createWebhookApp } from "./webhook-receiver.js";
export type { WebhookServerOptions } from "./webhook-receiver.js";
export * from "./types.js";

// ---------------------------------------------------------------------------
// Start webhook server when run directly
// ---------------------------------------------------------------------------

const isDirectRun =
  process.argv[1]?.endsWith("index.ts") ||
  process.argv[1]?.endsWith("index.js");

if (isDirectRun) {
  startServer();
}

async function startServer(): Promise<void> {
  // Dynamic import to avoid loading @hono/node-server when used as library
  const { serve } = await import("@hono/node-server");
  const { createWebhookApp } = await import("./webhook-receiver.js");
  const { DeliverabilityMonitor } = await import(
    "./deliverability-monitor.js"
  );

  const port = parseInt(process.env.PORT ?? "3100", 10);
  const secret = process.env.WEBHOOK_SECRET;

  const monitor = new DeliverabilityMonitor();
  const app = createWebhookApp({ webhookSecret: secret, monitor });

  console.log(
    JSON.stringify({
      level: "info",
      message: "GTM Email Infrastructure webhook server starting",
      port,
      webhook_secret_configured: !!secret,
      timestamp: new Date().toISOString(),
    })
  );

  serve({ fetch: app.fetch, port }, (info) => {
    console.log(
      JSON.stringify({
        level: "info",
        message: `Server listening on http://localhost:${info.port}`,
        timestamp: new Date().toISOString(),
      })
    );
  });
}
