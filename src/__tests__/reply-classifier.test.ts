import { describe, it, expect } from "vitest";
import { classifyReply } from "../reply-classifier.js";

describe("classifyReply", () => {
  // -------------------------------------------------------------------
  // POSITIVE replies
  // -------------------------------------------------------------------
  describe("POSITIVE classification", () => {
    it("detects 'interested' replies", () => {
      expect(classifyReply("Yes, I'm interested in learning more.")).toBe(
        "POSITIVE"
      );
    });

    it("detects scheduling intent", () => {
      expect(classifyReply("Can we schedule a call next week?")).toBe(
        "POSITIVE"
      );
    });

    it("detects conversational interest", () => {
      expect(classifyReply("Sure, tell me more about how this works.")).toBe(
        "POSITIVE"
      );
    });

    it("detects Calendly links as positive", () => {
      expect(
        classifyReply("Here's my calendly: https://calendly.com/john")
      ).toBe("POSITIVE");
    });

    it("detects 'sounds great' as positive", () => {
      expect(classifyReply("Sounds great, let's do it!")).toBe("POSITIVE");
    });
  });

  // -------------------------------------------------------------------
  // NEGATIVE replies
  // -------------------------------------------------------------------
  describe("NEGATIVE classification", () => {
    it("detects 'not interested' replies", () => {
      expect(classifyReply("Thanks, but we're not interested.")).toBe(
        "NEGATIVE"
      );
    });

    it("detects 'no thanks' replies", () => {
      expect(classifyReply("No thanks, we already have a vendor.")).toBe(
        "NEGATIVE"
      );
    });

    it("detects 'not the right time' replies", () => {
      expect(
        classifyReply("This is not the right time for us to evaluate new tools.")
      ).toBe("NEGATIVE");
    });

    it("detects 'we're all set' replies", () => {
      expect(classifyReply("We're all set, appreciate the outreach.")).toBe(
        "NEGATIVE"
      );
    });

    it("detects polite declines with 'pass'", () => {
      expect(classifyReply("Going to pass on this one, thanks.")).toBe(
        "NEGATIVE"
      );
    });
  });

  // -------------------------------------------------------------------
  // OOO (Out of Office) replies
  // -------------------------------------------------------------------
  describe("OOO classification", () => {
    it("detects standard out of office", () => {
      expect(
        classifyReply(
          "I am out of office until January 15th. I will have limited access to email."
        )
      ).toBe("OOO");
    });

    it("detects vacation auto-replies", () => {
      expect(
        classifyReply(
          "Thanks for your email! I'm on vacation and will return on Monday."
        )
      ).toBe("OOO");
    });

    it("detects 'automatic reply' headers", () => {
      expect(
        classifyReply("Automatic Reply: I am away from the office this week.")
      ).toBe("OOO");
    });

    it("detects 'away from' phrasing", () => {
      expect(
        classifyReply("I'm currently away from my desk until next Friday.")
      ).toBe("OOO");
    });
  });

  // -------------------------------------------------------------------
  // UNSUBSCRIBE replies
  // -------------------------------------------------------------------
  describe("UNSUBSCRIBE classification", () => {
    it("detects 'unsubscribe' requests", () => {
      expect(classifyReply("Please unsubscribe me from this list.")).toBe(
        "UNSUBSCRIBE"
      );
    });

    it("detects 'opt out' requests", () => {
      expect(classifyReply("I'd like to opt out of these emails.")).toBe(
        "UNSUBSCRIBE"
      );
    });

    it("detects 'remove from list' requests", () => {
      expect(
        classifyReply("Remove me from your list immediately.")
      ).toBe("UNSUBSCRIBE");
    });

    it("detects 'stop emailing' requests", () => {
      expect(classifyReply("Stop emailing me.")).toBe("UNSUBSCRIBE");
    });

    it("detects 'do not contact' requests", () => {
      expect(classifyReply("Do not contact me again.")).toBe("UNSUBSCRIBE");
    });
  });

  // -------------------------------------------------------------------
  // UNKNOWN replies
  // -------------------------------------------------------------------
  describe("UNKNOWN classification", () => {
    it("classifies generic replies as UNKNOWN", () => {
      expect(classifyReply("Can you send me the pricing sheet?")).toBe(
        "UNKNOWN"
      );
    });

    it("classifies empty strings as UNKNOWN", () => {
      expect(classifyReply("")).toBe("UNKNOWN");
    });

    it("classifies whitespace-only as UNKNOWN", () => {
      expect(classifyReply("   ")).toBe("UNKNOWN");
    });

    it("classifies ambiguous replies as UNKNOWN", () => {
      expect(classifyReply("Received, thanks.")).toBe("UNKNOWN");
    });
  });

  // -------------------------------------------------------------------
  // Priority ordering: OOO/UNSUBSCRIBE checked before POSITIVE/NEGATIVE
  // -------------------------------------------------------------------
  describe("classification priority", () => {
    it("OOO takes precedence over POSITIVE keywords", () => {
      // Contains both 'interested' and 'out of office'
      expect(
        classifyReply(
          "I'm interested but I'm out of office until Monday. Let's schedule when I return."
        )
      ).toBe("OOO");
    });

    it("UNSUBSCRIBE takes precedence over NEGATIVE keywords", () => {
      // Contains both 'not interested' and 'unsubscribe'
      expect(
        classifyReply(
          "Not interested. Please unsubscribe me from all future emails."
        )
      ).toBe("UNSUBSCRIBE");
    });
  });
});
