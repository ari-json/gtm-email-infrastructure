/**
 * Core type definitions for the GTM email infrastructure toolkit.
 *
 * These types model the full lifecycle of a cold email campaign:
 * webhook events from email platforms, reply classification,
 * domain management, and deliverability tracking.
 */

// ---------------------------------------------------------------------------
// Webhook Events
// ---------------------------------------------------------------------------

export type WebhookEventType =
  | "reply"
  | "bounce"
  | "open"
  | "click"
  | "unsubscribe";

export type BounceType = "hard" | "soft";

export interface WebhookEvent {
  /** Unique event ID from the email platform */
  event_id: string;
  /** Type of event */
  type: WebhookEventType;
  /** Campaign identifier */
  campaign_id: string;
  /** Recipient email address */
  to_email: string;
  /** Sender email address */
  from_email: string;
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Raw event payload — varies by event type */
  payload: Record<string, unknown>;
}

export interface ReplyEvent extends WebhookEvent {
  type: "reply";
  payload: {
    subject: string;
    body: string;
    in_reply_to?: string;
  };
}

export interface BounceEvent extends WebhookEvent {
  type: "bounce";
  payload: {
    bounce_type: BounceType;
    diagnostic_code?: string;
    reason?: string;
  };
}

export interface OpenEvent extends WebhookEvent {
  type: "open" | "click";
  payload: {
    user_agent?: string;
    ip_address?: string;
    link_url?: string;
  };
}

// ---------------------------------------------------------------------------
// Reply Classification
// ---------------------------------------------------------------------------

export type ReplyCategory =
  | "POSITIVE"
  | "NEGATIVE"
  | "OOO"
  | "UNSUBSCRIBE"
  | "UNKNOWN";

// ---------------------------------------------------------------------------
// Domain Management
// ---------------------------------------------------------------------------

export type DomainStatus = "warming" | "warmed" | "paused" | "flagged";

export interface DomainConfig {
  /** The sending domain (e.g., outreach-acme.com) */
  domain: string;
  /** Sender email address on this domain */
  sender_email: string;
  /** Current warmup/operational status */
  status: DomainStatus;
  /** Max emails per day for this domain */
  daily_limit: number;
  /** Emails sent today (resets at midnight) */
  sends_today: number;
  /** ISO date string of last reset */
  last_reset_date: string;
}

export interface SendRecord {
  /** The domain used to send */
  domain: string;
  /** Recipient email */
  to_email: string;
  /** Campaign ID */
  campaign_id: string;
  /** ISO 8601 timestamp */
  sent_at: string;
}

// ---------------------------------------------------------------------------
// Deliverability Tracking
// ---------------------------------------------------------------------------

export interface CampaignStats {
  campaign_id: string;
  total_sent: number;
  total_opens: number;
  total_replies: number;
  total_bounces: number;
  hard_bounces: number;
  soft_bounces: number;
  open_rate: number;
  reply_rate: number;
  bounce_rate: number;
}

export interface DomainHealth {
  domain: string;
  total_sent: number;
  total_bounces: number;
  hard_bounces: number;
  bounce_rate: number;
  flagged: boolean;
}
