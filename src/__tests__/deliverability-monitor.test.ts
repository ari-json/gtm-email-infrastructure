import { describe, it, expect, beforeEach } from "vitest";
import { DeliverabilityMonitor } from "../deliverability-monitor.js";
import type { WebhookEvent, CampaignStats, DomainHealth } from "../types.js";

// Helper to create a webhook event with minimal boilerplate
function makeEvent(
  overrides: Partial<WebhookEvent> & { type: WebhookEvent["type"] }
): WebhookEvent {
  return {
    event_id: `evt_${Math.random().toString(36).slice(2, 8)}`,
    campaign_id: "campaign-1",
    to_email: "recipient@test.com",
    from_email: "sender@outreach.com",
    timestamp: new Date().toISOString(),
    payload: {},
    ...overrides,
  };
}

describe("DeliverabilityMonitor", () => {
  let monitor: DeliverabilityMonitor;

  beforeEach(() => {
    monitor = new DeliverabilityMonitor({ bounceThreshold: 0.05 });
  });

  // -------------------------------------------------------------------
  // Event recording and stats
  // -------------------------------------------------------------------
  describe("recordEvent and getCampaignStats", () => {
    it("tracks opens for a campaign", () => {
      monitor.recordSend("campaign-1", "outreach.com");
      monitor.recordEvent(makeEvent({ type: "open" }));

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.total_opens).toBe(1);
    });

    it("tracks replies for a campaign", () => {
      monitor.recordSend("campaign-1", "outreach.com");
      monitor.recordEvent(makeEvent({ type: "reply" }));

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.total_replies).toBe(1);
    });

    it("tracks hard bounces separately from soft bounces", () => {
      monitor.recordSend("campaign-1", "outreach.com");
      monitor.recordSend("campaign-1", "outreach.com");

      monitor.recordEvent(
        makeEvent({
          type: "bounce",
          payload: { bounce_type: "hard" },
        })
      );
      monitor.recordEvent(
        makeEvent({
          type: "bounce",
          payload: { bounce_type: "soft" },
        })
      );

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.hard_bounces).toBe(1);
      expect(stats.soft_bounces).toBe(1);
      expect(stats.total_bounces).toBe(2);
    });

    it("defaults to soft bounce when bounce_type is missing", () => {
      monitor.recordSend("campaign-1", "outreach.com");
      monitor.recordEvent(
        makeEvent({
          type: "bounce",
          payload: {},
        })
      );

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.soft_bounces).toBe(1);
      expect(stats.hard_bounces).toBe(0);
    });
  });

  // -------------------------------------------------------------------
  // Rate calculations
  // -------------------------------------------------------------------
  describe("rate calculations", () => {
    it("calculates correct open rate", () => {
      // Send 10 emails, 3 opens
      for (let i = 0; i < 10; i++) {
        monitor.recordSend("campaign-1", "outreach.com");
      }
      for (let i = 0; i < 3; i++) {
        monitor.recordEvent(makeEvent({ type: "open" }));
      }

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.open_rate).toBe(0.3);
    });

    it("calculates correct reply rate", () => {
      for (let i = 0; i < 20; i++) {
        monitor.recordSend("campaign-1", "outreach.com");
      }
      monitor.recordEvent(makeEvent({ type: "reply" }));

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.reply_rate).toBe(0.05);
    });

    it("calculates correct bounce rate", () => {
      for (let i = 0; i < 100; i++) {
        monitor.recordSend("campaign-1", "outreach.com");
      }
      for (let i = 0; i < 6; i++) {
        monitor.recordEvent(
          makeEvent({
            type: "bounce",
            payload: { bounce_type: "hard" },
          })
        );
      }

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.bounce_rate).toBe(0.06);
    });

    it("returns zero rates when no sends recorded", () => {
      // Record an event for a campaign without recordSend
      monitor.recordEvent(makeEvent({ type: "open" }));

      const stats = monitor.getCampaignStats("campaign-1") as CampaignStats;
      expect(stats.open_rate).toBe(0);
      expect(stats.reply_rate).toBe(0);
      expect(stats.bounce_rate).toBe(0);
    });
  });

  // -------------------------------------------------------------------
  // Multi-campaign support
  // -------------------------------------------------------------------
  describe("multi-campaign tracking", () => {
    it("tracks campaigns independently", () => {
      monitor.recordSend("campaign-1", "outreach.com");
      monitor.recordSend("campaign-2", "outreach.com");

      monitor.recordEvent(makeEvent({ type: "reply", campaign_id: "campaign-1" }));
      monitor.recordEvent(makeEvent({ type: "bounce", campaign_id: "campaign-2", payload: { bounce_type: "hard" } }));

      const stats1 = monitor.getCampaignStats("campaign-1") as CampaignStats;
      const stats2 = monitor.getCampaignStats("campaign-2") as CampaignStats;

      expect(stats1.total_replies).toBe(1);
      expect(stats1.total_bounces).toBe(0);

      expect(stats2.total_replies).toBe(0);
      expect(stats2.total_bounces).toBe(1);
    });

    it("returns all campaigns when no ID specified", () => {
      monitor.recordSend("campaign-1", "outreach.com");
      monitor.recordSend("campaign-2", "outreach.com");

      const all = monitor.getCampaignStats() as CampaignStats[];
      expect(all).toHaveLength(2);
    });

    it("throws on unknown campaign", () => {
      expect(() => monitor.getCampaignStats("nonexistent")).toThrow(
        "Unknown campaign"
      );
    });
  });

  // -------------------------------------------------------------------
  // Domain flagging
  // -------------------------------------------------------------------
  describe("getFlaggedDomains", () => {
    it("flags domains exceeding bounce threshold", () => {
      // 10 sends, 1 hard bounce = 10% bounce rate, above 5% threshold
      for (let i = 0; i < 10; i++) {
        monitor.recordSend("campaign-1", "bad-domain.com");
      }
      monitor.recordEvent(
        makeEvent({
          type: "bounce",
          from_email: "sender@bad-domain.com",
          payload: { bounce_type: "hard" },
        })
      );

      const flagged = monitor.getFlaggedDomains();
      expect(flagged).toHaveLength(1);
      expect(flagged[0].domain).toBe("bad-domain.com");
      expect(flagged[0].flagged).toBe(true);
      expect(flagged[0].bounce_rate).toBe(0.1);
    });

    it("does not flag domains below threshold", () => {
      // 100 sends, 2 bounces = 2% bounce rate, below 5% threshold
      for (let i = 0; i < 100; i++) {
        monitor.recordSend("campaign-1", "good-domain.com");
      }
      for (let i = 0; i < 2; i++) {
        monitor.recordEvent(
          makeEvent({
            type: "bounce",
            from_email: "sender@good-domain.com",
            payload: { bounce_type: "soft" },
          })
        );
      }

      const flagged = monitor.getFlaggedDomains();
      expect(flagged).toHaveLength(0);
    });

    it("returns empty array when no domains have sends", () => {
      expect(monitor.getFlaggedDomains()).toEqual([]);
    });
  });

  // -------------------------------------------------------------------
  // getAllDomainHealth
  // -------------------------------------------------------------------
  describe("getAllDomainHealth", () => {
    it("returns health for all tracked domains", () => {
      monitor.recordSend("c1", "alpha.com");
      monitor.recordSend("c1", "beta.com");

      const health = monitor.getAllDomainHealth();
      expect(health).toHaveLength(2);

      const domains = health.map((h) => h.domain).sort();
      expect(domains).toEqual(["alpha.com", "beta.com"]);
    });

    it("correctly marks flagged vs healthy domains", () => {
      // alpha: 10 sends, 1 bounce (10% > 5%)
      for (let i = 0; i < 10; i++) {
        monitor.recordSend("c1", "alpha.com");
      }
      monitor.recordEvent(
        makeEvent({
          type: "bounce",
          from_email: "s@alpha.com",
          payload: { bounce_type: "hard" },
        })
      );

      // beta: 100 sends, 1 bounce (1% < 5%)
      for (let i = 0; i < 100; i++) {
        monitor.recordSend("c1", "beta.com");
      }
      monitor.recordEvent(
        makeEvent({
          type: "bounce",
          from_email: "s@beta.com",
          payload: { bounce_type: "soft" },
        })
      );

      const health = monitor.getAllDomainHealth();
      const alpha = health.find((h) => h.domain === "alpha.com")!;
      const beta = health.find((h) => h.domain === "beta.com")!;

      expect(alpha.flagged).toBe(true);
      expect(beta.flagged).toBe(false);
    });
  });
});
