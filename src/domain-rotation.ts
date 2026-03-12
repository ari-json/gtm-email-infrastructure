/**
 * Multi-domain sender rotation for cold email campaigns.
 *
 * When sending 22K+ emails across campaigns, you cannot blast from
 * a single domain without destroying deliverability. This module
 * manages a pool of sending domains, enforces daily limits, and
 * rotates through them round-robin to distribute volume evenly.
 *
 * Domains in "warming" status get lower limits (default 10/day)
 * to build sender reputation gradually before graduating to full
 * volume (default 30/day).
 */

import type { DomainConfig, DomainStatus, SendRecord } from "./types.js";

const DEFAULT_WARMED_LIMIT = 30;
const DEFAULT_WARMING_LIMIT = 10;

export interface DomainRotatorOptions {
  /** Max sends per day for warmed domains (default: 30) */
  warmedDailyLimit?: number;
  /** Max sends per day for warming domains (default: 10) */
  warmingDailyLimit?: number;
}

export class DomainRotator {
  private domains: Map<string, DomainConfig> = new Map();
  private sendLog: SendRecord[] = [];
  private lastSelectedIndex = -1;

  private readonly warmedLimit: number;
  private readonly warmingLimit: number;

  constructor(options: DomainRotatorOptions = {}) {
    this.warmedLimit = options.warmedDailyLimit ?? DEFAULT_WARMED_LIMIT;
    this.warmingLimit = options.warmingDailyLimit ?? DEFAULT_WARMING_LIMIT;
  }

  /**
   * Register a sending domain in the rotation pool.
   */
  addDomain(
    domain: string,
    senderEmail: string,
    status: DomainStatus = "warming"
  ): void {
    const limit =
      status === "warming" ? this.warmingLimit : this.warmedLimit;

    this.domains.set(domain, {
      domain,
      sender_email: senderEmail,
      status,
      daily_limit: limit,
      sends_today: 0,
      last_reset_date: todayDateString(),
    });
  }

  /**
   * Get the next available sender domain using round-robin rotation.
   *
   * Skips domains that are paused, flagged, or have hit their daily limit.
   * Resets daily counters if the date has changed since last reset.
   *
   * @returns The next DomainConfig to send from, or null if all exhausted
   */
  getNextSender(): DomainConfig | null {
    const domainList = Array.from(this.domains.values());
    if (domainList.length === 0) return null;

    const today = todayDateString();

    // Reset counters for any domain whose last reset was a previous day
    for (const config of domainList) {
      if (config.last_reset_date !== today) {
        config.sends_today = 0;
        config.last_reset_date = today;
      }
    }

    // Round-robin: try each domain starting after the last selected
    for (let i = 0; i < domainList.length; i++) {
      const index = (this.lastSelectedIndex + 1 + i) % domainList.length;
      const candidate = domainList[index];

      if (!isAvailable(candidate)) continue;

      this.lastSelectedIndex = index;
      return candidate;
    }

    return null;
  }

  /**
   * Record that a send was made from a specific domain.
   */
  recordSend(domain: string, toEmail: string, campaignId: string): void {
    const config = this.domains.get(domain);
    if (!config) {
      throw new Error(`Unknown domain: ${domain}`);
    }

    const today = todayDateString();
    if (config.last_reset_date !== today) {
      config.sends_today = 0;
      config.last_reset_date = today;
    }

    config.sends_today += 1;

    this.sendLog.push({
      domain,
      to_email: toEmail,
      campaign_id: campaignId,
      sent_at: new Date().toISOString(),
    });
  }

  /**
   * Get health/status info for all domains or a specific domain.
   */
  getDomainHealth(domain?: string): DomainConfig | DomainConfig[] {
    if (domain) {
      const config = this.domains.get(domain);
      if (!config) throw new Error(`Unknown domain: ${domain}`);
      return { ...config };
    }
    return Array.from(this.domains.values()).map((d) => ({ ...d }));
  }

  /**
   * Update a domain's status (e.g., graduate from warming to warmed).
   */
  setDomainStatus(domain: string, status: DomainStatus): void {
    const config = this.domains.get(domain);
    if (!config) throw new Error(`Unknown domain: ${domain}`);

    config.status = status;

    // Adjust daily limit when status changes
    if (status === "warming") {
      config.daily_limit = this.warmingLimit;
    } else if (status === "warmed") {
      config.daily_limit = this.warmedLimit;
    }
  }

  /**
   * Get all send records (for debugging/reporting).
   */
  getSendLog(): SendRecord[] {
    return [...this.sendLog];
  }
}

function isAvailable(config: DomainConfig): boolean {
  if (config.status === "paused" || config.status === "flagged") return false;
  if (config.sends_today >= config.daily_limit) return false;
  return true;
}

function todayDateString(): string {
  return new Date().toISOString().split("T")[0];
}
