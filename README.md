# GTM Email Infrastructure

A TypeScript toolkit for managing cold email campaign infrastructure at scale. Built from real experience sending **22,000+ emails across 23 campaigns** with multi-domain rotation, deliverability monitoring, and automated reply classification.

## Why This Exists

Cold email at scale breaks without infrastructure. You cannot send 22K emails from a single domain without landing in spam. You need:

- **Multi-domain rotation** to distribute send volume and protect sender reputation
- **Daily limit enforcement** with warming schedules for new domains
- **Bounce monitoring** to flag and pause domains before they poison your deliverability
- **Webhook handling** to process replies, bounces, and opens in real-time
- **Reply classification** to route responses to the right workflow automatically

This toolkit implements all of these as composable TypeScript modules.

## Quick Start

```bash
npm install
npm run build
npm test
```

Start the webhook server:

```bash
# Without auth
npm start

# With webhook secret
WEBHOOK_SECRET=your-secret-here npm start
```

The server starts on port 3100 by default (configurable via `PORT` env var).

## Modules

### Reply Classifier

Rule-based classification of email replies into actionable categories. No API keys required.

```typescript
import { classifyReply } from "gtm-email-infrastructure";

classifyReply("Yes, I'm interested in learning more");     // "POSITIVE"
classifyReply("Not interested, thanks");                    // "NEGATIVE"
classifyReply("I am out of office until Monday");           // "OOO"
classifyReply("Please unsubscribe me");                     // "UNSUBSCRIBE"
classifyReply("Can you send the pricing sheet?");           // "UNKNOWN"
```

Categories are checked in priority order (OOO > UNSUBSCRIBE > NEGATIVE > POSITIVE) so that an out-of-office reply containing "interested" is correctly classified as OOO, not POSITIVE.

### Domain Rotator

Multi-domain sender rotation with daily limits and warmup support.

```typescript
import { DomainRotator } from "gtm-email-infrastructure";

const rotator = new DomainRotator({
  warmedDailyLimit: 30,    // Full volume for established domains
  warmingDailyLimit: 10,   // Conservative limit for new domains
});

// Register sending domains
rotator.addDomain("outreach-1.com", "send@outreach-1.com", "warmed");
rotator.addDomain("outreach-2.com", "send@outreach-2.com", "warmed");
rotator.addDomain("outreach-3.com", "send@outreach-3.com", "warming");

// Round-robin rotation — automatically skips exhausted/paused domains
const sender = rotator.getNextSender();
if (sender) {
  // Send email using sender.sender_email
  rotator.recordSend(sender.domain, "prospect@company.com", "campaign-q1");
}

// Graduate a domain from warming to full volume
rotator.setDomainStatus("outreach-3.com", "warmed");

// Check domain health
const health = rotator.getDomainHealth();
```

### Deliverability Monitor

Track bounces, opens, and replies per campaign and per domain. Flags domains exceeding configurable bounce thresholds.

```typescript
import { DeliverabilityMonitor } from "gtm-email-infrastructure";

const monitor = new DeliverabilityMonitor({
  bounceThreshold: 0.05,  // Flag domains with >5% bounce rate
});

// Record sends (required for rate calculation)
monitor.recordSend("campaign-q1", "outreach-1.com");

// Record webhook events
monitor.recordEvent({
  event_id: "evt_123",
  type: "bounce",
  campaign_id: "campaign-q1",
  to_email: "bad@example.com",
  from_email: "send@outreach-1.com",
  timestamp: new Date().toISOString(),
  payload: { bounce_type: "hard" },
});

// Get campaign stats
const stats = monitor.getCampaignStats("campaign-q1");
// { total_sent: 1, bounce_rate: 1, hard_bounces: 1, ... }

// Get flagged domains (bounce rate > threshold)
const flagged = monitor.getFlaggedDomains();
// [{ domain: "outreach-1.com", bounce_rate: 1.0, flagged: true, ... }]
```

### Webhook Receiver

Hono-based HTTP server that receives SmartLead-style webhook events, validates secrets, and logs structured JSON.

```typescript
import { createWebhookApp } from "gtm-email-infrastructure";

const app = createWebhookApp({
  webhookSecret: "your-secret",
  monitor: new DeliverabilityMonitor(),
});

// Endpoints:
// GET  /health              — health check (no auth)
// POST /webhook/reply       — handle email replies
// POST /webhook/bounce      — handle bounces
// POST /webhook/open        — handle opens/clicks
// GET  /stats               — campaign & domain health
```

Webhook endpoints require `?secret=your-secret` query parameter when a secret is configured.

## Project Structure

```
src/
  index.ts                     # Entry point, re-exports all modules
  types.ts                     # TypeScript interfaces
  reply-classifier.ts          # Rule-based reply classification
  domain-rotation.ts           # Multi-domain sender rotation
  deliverability-monitor.ts    # Bounce/open/reply tracking
  webhook-receiver.ts          # Hono webhook server
  __tests__/
    reply-classifier.test.ts   # 25 tests
    domain-rotation.test.ts    # 16 tests
    deliverability-monitor.test.ts  # 16 tests
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run dev` | Run with tsx (hot reload) |
| `npm start` | Run compiled output |
| `npm test` | Run test suite (vitest) |
| `npm run test:watch` | Run tests in watch mode |

## Design Decisions

- **No external API keys** — Everything runs locally. Reply classification uses pattern matching instead of LLM calls because cold email replies follow predictable patterns, and you do not want API latency in your webhook pipeline.

- **In-memory storage** — Domain state and event logs are held in memory. For production, swap the Maps for Redis or Postgres. The interfaces stay the same.

- **Hono over Express** — Hono is lighter, types-first, and runs on edge runtimes. The webhook receiver works anywhere Node.js runs.

- **Conservative defaults** — 30 emails/day per warmed domain, 10/day warming, 5% bounce threshold. These numbers come from running real campaigns and watching what gets you flagged.

## License

MIT
