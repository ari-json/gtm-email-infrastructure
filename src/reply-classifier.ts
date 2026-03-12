/**
 * Rule-based reply classifier for cold email responses.
 *
 * Classifies replies into actionable categories without requiring
 * external API keys. Patterns are ordered by specificity — more
 * specific matches (OOO, UNSUBSCRIBE) are checked before broader
 * ones (POSITIVE, NEGATIVE) to avoid misclassification.
 */

import type { ReplyCategory } from "./types.js";

// Patterns ordered from most specific to least specific.
// Each pattern is a lowercase substring match against the reply body.
const PATTERNS: { category: ReplyCategory; keywords: string[] }[] = [
  {
    category: "OOO",
    keywords: [
      "out of office",
      "out of the office",
      "away from",
      "on vacation",
      "on holiday",
      "return on",
      "returning on",
      "i am away",
      "i'm away",
      "limited access to email",
      "auto-reply",
      "autoreply",
      "automatic reply",
    ],
  },
  {
    category: "UNSUBSCRIBE",
    keywords: [
      "unsubscribe",
      "opt out",
      "opt-out",
      "remove from list",
      "remove me from",
      "remove my email",
      "stop emailing",
      "stop sending",
      "do not contact",
      "don't contact",
      "take me off",
    ],
  },
  {
    category: "NEGATIVE",
    keywords: [
      "not interested",
      "no thanks",
      "no thank you",
      "no, thanks",
      "no, thank you",
      "pass on this",
      "not a fit",
      "not the right time",
      "please remove",
      "don't reach out",
      "not looking",
      "we're all set",
      "we are all set",
      "already have a solution",
      "not in the market",
    ],
  },
  {
    category: "POSITIVE",
    keywords: [
      "interested",
      "tell me more",
      "love to learn more",
      "like to learn more",
      "schedule a call",
      "set up a call",
      "set up a time",
      "let's chat",
      "let's talk",
      "let's connect",
      "send me more info",
      "send more info",
      "sounds interesting",
      "sounds great",
      "i'd like to",
      "when are you free",
      "when are you available",
      "yes",
      "sure",
      "book a time",
      "calendly",
    ],
  },
];

/**
 * Classify an email reply body into an actionable category.
 *
 * Uses substring matching against known patterns. Returns the first
 * matching category (checked in order: OOO, UNSUBSCRIBE, NEGATIVE,
 * POSITIVE) or UNKNOWN if no patterns match.
 *
 * @param body - The raw text body of the reply email
 * @returns The classified category
 */
export function classifyReply(body: string): ReplyCategory {
  if (!body || body.trim().length === 0) {
    return "UNKNOWN";
  }

  const normalized = body.toLowerCase();

  for (const { category, keywords } of PATTERNS) {
    for (const keyword of keywords) {
      if (normalized.includes(keyword)) {
        return category;
      }
    }
  }

  return "UNKNOWN";
}
