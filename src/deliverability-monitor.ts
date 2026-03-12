/**
 * Deliverability monitoring for cold email campaigns.
 *
 * Tracks webhook events (bounces, opens, replies) and computes
 * per-campaign and per-domain health metrics. Flags domains that
 * exceed a configurable bounce threshold (default 5%) so you can
 * pause them before they tank your sender reputation.
 *
 * At 22K+ emails across 23 campaigns, deliverability monitoring
 * is not optional — a single bad domain can poison your entire
 * sending infrastructure.
 */

import type {
  BounceType,
  CampaignStats,
  DomainHealth,
  WebhookEvent,
  WebhookEventType,
} from "./types.js";

export interface DeliverabilityMonitorOptions {
  /** Bounce rate threshold above which a domain gets flagged (default: 0.05 = 5%) */
  bounceThreshold?: number;
}

interface InternalCampaignData {
  total_sent: number;
  opens: number;
  replies: number;
  hard_bounces: number;
  soft_bounces: number;
}

interface InternalDomainData {
  total_sent: number;
  hard_bounces: number;
  soft_bounces: number;
}

export class DeliverabilityMonitor {
  private campaigns: Map<string, InternalCampaignData> = new Map();
  private domains: Map<string, InternalDomainData> = new Map();
  private events: WebhookEvent[] = [];

  private readonly bounceThreshold: number;

  constructor(options: DeliverabilityMonitorOptions = {}) {
    this.bounceThreshold = options.bounceThreshold ?? 0.05;
  }

  /**
   * Record a send event. Must be called for each email sent so that
   * rates (bounce rate, reply rate, etc.) are calculated correctly.
   */
  recordSend(campaignId: string, fromDomain: string): void {
    this.ensureCampaign(campaignId);
    this.ensureDomain(fromDomain);

    this.campaigns.get(campaignId)!.total_sent += 1;
    this.domains.get(fromDomain)!.total_sent += 1;
  }

  /**
   * Record a webhook event (bounce, open, reply, etc.).
   */
  recordEvent(event: WebhookEvent): void {
    this.events.push(event);
    this.ensureCampaign(event.campaign_id);

    const fromDomain = extractDomain(event.from_email);
    this.ensureDomain(fromDomain);

    const campaign = this.campaigns.get(event.campaign_id)!;
    const domain = this.domains.get(fromDomain)!;

    switch (event.type) {
      case "open":
      case "click":
        campaign.opens += 1;
        break;

      case "reply":
        campaign.replies += 1;
        break;

      case "bounce": {
        const bounceType =
          (event.payload as { bounce_type?: BounceType }).bounce_type ??
          "soft";
        if (bounceType === "hard") {
          campaign.hard_bounces += 1;
          domain.hard_bounces += 1;
        } else {
          campaign.soft_bounces += 1;
          domain.soft_bounces += 1;
        }
        break;
      }

      // Unsubscribe events are logged but don't affect deliverability metrics
      case "unsubscribe":
        break;
    }
  }

  /**
   * Get stats for a specific campaign or all campaigns.
   */
  getCampaignStats(campaignId?: string): CampaignStats | CampaignStats[] {
    if (campaignId) {
      const data = this.campaigns.get(campaignId);
      if (!data) throw new Error(`Unknown campaign: ${campaignId}`);
      return buildCampaignStats(campaignId, data);
    }

    return Array.from(this.campaigns.entries()).map(([id, data]) =>
      buildCampaignStats(id, data)
    );
  }

  /**
   * Get domains whose bounce rate exceeds the configured threshold.
   * These should be paused immediately to protect sender reputation.
   */
  getFlaggedDomains(): DomainHealth[] {
    const flagged: DomainHealth[] = [];

    for (const [domain, data] of this.domains.entries()) {
      // Need at least some sends to calculate a meaningful rate
      if (data.total_sent === 0) continue;

      const totalBounces = data.hard_bounces + data.soft_bounces;
      const bounceRate = totalBounces / data.total_sent;

      if (bounceRate > this.bounceThreshold) {
        flagged.push({
          domain,
          total_sent: data.total_sent,
          total_bounces: totalBounces,
          hard_bounces: data.hard_bounces,
          bounce_rate: round(bounceRate, 4),
          flagged: true,
        });
      }
    }

    return flagged;
  }

  /**
   * Get health data for all tracked domains.
   */
  getAllDomainHealth(): DomainHealth[] {
    const result: DomainHealth[] = [];

    for (const [domain, data] of this.domains.entries()) {
      const totalBounces = data.hard_bounces + data.soft_bounces;
      const bounceRate =
        data.total_sent > 0 ? totalBounces / data.total_sent : 0;

      result.push({
        domain,
        total_sent: data.total_sent,
        total_bounces: totalBounces,
        hard_bounces: data.hard_bounces,
        bounce_rate: round(bounceRate, 4),
        flagged: bounceRate > this.bounceThreshold,
      });
    }

    return result;
  }

  /**
   * Get all recorded events (for debugging/export).
   */
  getEvents(): WebhookEvent[] {
    return [...this.events];
  }

  private ensureCampaign(campaignId: string): void {
    if (!this.campaigns.has(campaignId)) {
      this.campaigns.set(campaignId, {
        total_sent: 0,
        opens: 0,
        replies: 0,
        hard_bounces: 0,
        soft_bounces: 0,
      });
    }
  }

  private ensureDomain(domain: string): void {
    if (!this.domains.has(domain)) {
      this.domains.set(domain, {
        total_sent: 0,
        hard_bounces: 0,
        soft_bounces: 0,
      });
    }
  }
}

function buildCampaignStats(
  campaignId: string,
  data: InternalCampaignData
): CampaignStats {
  const totalBounces = data.hard_bounces + data.soft_bounces;
  const sent = data.total_sent;

  return {
    campaign_id: campaignId,
    total_sent: sent,
    total_opens: data.opens,
    total_replies: data.replies,
    total_bounces: totalBounces,
    hard_bounces: data.hard_bounces,
    soft_bounces: data.soft_bounces,
    open_rate: sent > 0 ? round(data.opens / sent, 4) : 0,
    reply_rate: sent > 0 ? round(data.replies / sent, 4) : 0,
    bounce_rate: sent > 0 ? round(totalBounces / sent, 4) : 0,
  };
}

function extractDomain(email: string): string {
  const parts = email.split("@");
  return parts.length > 1 ? parts[1] : email;
}

function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
