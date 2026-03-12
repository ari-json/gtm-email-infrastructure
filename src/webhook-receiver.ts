/**
 * Webhook receiver for email platform events (SmartLead-style).
 *
 * Receives POST webhooks for replies, bounces, opens, and clicks.
 * Validates a shared secret via query parameter, logs events as
 * structured JSON, and feeds them to the DeliverabilityMonitor.
 *
 * Built with Hono for minimal overhead and easy deployment to
 * any Node.js environment, edge runtime, or serverless platform.
 */

import { Hono } from "hono";
import { classifyReply } from "./reply-classifier.js";
import { DeliverabilityMonitor } from "./deliverability-monitor.js";
import type { WebhookEvent, WebhookEventType } from "./types.js";

export interface WebhookServerOptions {
  /** Shared secret for webhook validation (query param: ?secret=xxx) */
  webhookSecret?: string;
  /** DeliverabilityMonitor instance to feed events into */
  monitor?: DeliverabilityMonitor;
}

/**
 * Create the Hono app for webhook handling.
 * Separated from server startup so it can be tested without binding a port.
 */
export function createWebhookApp(options: WebhookServerOptions = {}): Hono {
  const app = new Hono();
  const secret = options.webhookSecret ?? process.env.WEBHOOK_SECRET;
  const monitor = options.monitor ?? new DeliverabilityMonitor();

  // -----------------------------------------------------------------------
  // Middleware: validate webhook secret if configured
  // -----------------------------------------------------------------------
  app.use("/webhook/*", async (c, next) => {
    if (secret) {
      const provided = c.req.query("secret");
      if (provided !== secret) {
        return c.json({ error: "Invalid or missing webhook secret" }, 401);
      }
    }
    await next();
  });

  // -----------------------------------------------------------------------
  // Health check — no auth required
  // -----------------------------------------------------------------------
  app.get("/health", (c) => {
    return c.json({
      status: "ok",
      service: "gtm-email-infrastructure",
      timestamp: new Date().toISOString(),
    });
  });

  // -----------------------------------------------------------------------
  // POST /webhook/reply — handle email replies
  // -----------------------------------------------------------------------
  app.post("/webhook/reply", async (c) => {
    const body = await c.req.json();
    const event = parseWebhookEvent(body, "reply");

    const replyBody =
      typeof body.body === "string" ? body.body : String(body.body ?? "");
    const category = classifyReply(replyBody);

    monitor.recordEvent(event);

    const logEntry = {
      level: "info",
      event_type: "reply",
      event_id: event.event_id,
      campaign_id: event.campaign_id,
      to_email: event.to_email,
      classification: category,
      timestamp: event.timestamp,
    };
    console.log(JSON.stringify(logEntry));

    return c.json({
      received: true,
      event_id: event.event_id,
      classification: category,
    });
  });

  // -----------------------------------------------------------------------
  // POST /webhook/bounce — handle bounces
  // -----------------------------------------------------------------------
  app.post("/webhook/bounce", async (c) => {
    const body = await c.req.json();
    const event = parseWebhookEvent(body, "bounce");

    monitor.recordEvent(event);

    const logEntry = {
      level: "warn",
      event_type: "bounce",
      event_id: event.event_id,
      campaign_id: event.campaign_id,
      to_email: event.to_email,
      bounce_type: body.bounce_type ?? "soft",
      timestamp: event.timestamp,
    };
    console.log(JSON.stringify(logEntry));

    return c.json({
      received: true,
      event_id: event.event_id,
      bounce_type: body.bounce_type ?? "soft",
    });
  });

  // -----------------------------------------------------------------------
  // POST /webhook/open — handle opens and clicks
  // -----------------------------------------------------------------------
  app.post("/webhook/open", async (c) => {
    const body = await c.req.json();
    const event = parseWebhookEvent(body, "open");

    monitor.recordEvent(event);

    const logEntry = {
      level: "info",
      event_type: "open",
      event_id: event.event_id,
      campaign_id: event.campaign_id,
      to_email: event.to_email,
      timestamp: event.timestamp,
    };
    console.log(JSON.stringify(logEntry));

    return c.json({
      received: true,
      event_id: event.event_id,
    });
  });

  // -----------------------------------------------------------------------
  // GET /stats — campaign and domain health (bonus endpoint)
  // -----------------------------------------------------------------------
  app.get("/stats", (c) => {
    const campaigns = monitor.getCampaignStats();
    const domains = monitor.getAllDomainHealth();
    const flagged = monitor.getFlaggedDomains();

    return c.json({ campaigns, domains, flagged_domains: flagged });
  });

  return app;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseWebhookEvent(
  body: Record<string, unknown>,
  type: WebhookEventType
): WebhookEvent {
  return {
    event_id:
      typeof body.event_id === "string"
        ? body.event_id
        : generateEventId(),
    type,
    campaign_id: String(body.campaign_id ?? "unknown"),
    to_email: String(body.to_email ?? ""),
    from_email: String(body.from_email ?? ""),
    timestamp: new Date().toISOString(),
    payload: body,
  };
}

function generateEventId(): string {
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
