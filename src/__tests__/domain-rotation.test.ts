import { describe, it, expect, beforeEach } from "vitest";
import { DomainRotator } from "../domain-rotation.js";

describe("DomainRotator", () => {
  let rotator: DomainRotator;

  beforeEach(() => {
    rotator = new DomainRotator({
      warmedDailyLimit: 30,
      warmingDailyLimit: 10,
    });
  });

  // -------------------------------------------------------------------
  // Basic rotation
  // -------------------------------------------------------------------
  describe("round-robin rotation", () => {
    it("returns null when no domains are registered", () => {
      expect(rotator.getNextSender()).toBeNull();
    });

    it("returns the only domain when one is registered", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      const sender = rotator.getNextSender();
      expect(sender).not.toBeNull();
      expect(sender!.domain).toBe("alpha.com");
    });

    it("rotates across multiple domains", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.addDomain("beta.com", "send@beta.com", "warmed");
      rotator.addDomain("gamma.com", "send@gamma.com", "warmed");

      const first = rotator.getNextSender();
      const second = rotator.getNextSender();
      const third = rotator.getNextSender();
      const fourth = rotator.getNextSender(); // wraps around

      expect(first!.domain).toBe("alpha.com");
      expect(second!.domain).toBe("beta.com");
      expect(third!.domain).toBe("gamma.com");
      expect(fourth!.domain).toBe("alpha.com");
    });
  });

  // -------------------------------------------------------------------
  // Daily limits
  // -------------------------------------------------------------------
  describe("daily limit enforcement", () => {
    it("respects warmed domain daily limit", () => {
      rotator = new DomainRotator({ warmedDailyLimit: 3 });
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");

      // Send up to the limit
      for (let i = 0; i < 3; i++) {
        const sender = rotator.getNextSender();
        expect(sender).not.toBeNull();
        rotator.recordSend("alpha.com", `user${i}@test.com`, "campaign-1");
      }

      // Next call should return null — limit reached
      expect(rotator.getNextSender()).toBeNull();
    });

    it("skips exhausted domains and moves to available ones", () => {
      rotator = new DomainRotator({ warmedDailyLimit: 2 });
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.addDomain("beta.com", "send@beta.com", "warmed");

      // Exhaust alpha
      rotator.recordSend("alpha.com", "a@test.com", "c1");
      rotator.recordSend("alpha.com", "b@test.com", "c1");

      // getNextSender should skip alpha, return beta
      const sender = rotator.getNextSender();
      expect(sender!.domain).toBe("beta.com");
    });

    it("returns null when all domains are exhausted", () => {
      rotator = new DomainRotator({ warmedDailyLimit: 1 });
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.addDomain("beta.com", "send@beta.com", "warmed");

      rotator.recordSend("alpha.com", "a@test.com", "c1");
      rotator.recordSend("beta.com", "b@test.com", "c1");

      expect(rotator.getNextSender()).toBeNull();
    });
  });

  // -------------------------------------------------------------------
  // Warming vs warmed limits
  // -------------------------------------------------------------------
  describe("warming status", () => {
    it("applies lower limit for warming domains", () => {
      rotator = new DomainRotator({
        warmedDailyLimit: 30,
        warmingDailyLimit: 2,
      });
      rotator.addDomain("new-domain.com", "send@new-domain.com", "warming");

      const health = rotator.getDomainHealth(
        "new-domain.com"
      ) as import("../types.js").DomainConfig;
      expect(health.daily_limit).toBe(2);
      expect(health.status).toBe("warming");
    });

    it("updates limit when domain graduates to warmed", () => {
      rotator = new DomainRotator({
        warmedDailyLimit: 30,
        warmingDailyLimit: 10,
      });
      rotator.addDomain("new-domain.com", "send@new-domain.com", "warming");

      rotator.setDomainStatus("new-domain.com", "warmed");

      const health = rotator.getDomainHealth(
        "new-domain.com"
      ) as import("../types.js").DomainConfig;
      expect(health.daily_limit).toBe(30);
      expect(health.status).toBe("warmed");
    });
  });

  // -------------------------------------------------------------------
  // Paused and flagged domains
  // -------------------------------------------------------------------
  describe("paused/flagged domains", () => {
    it("skips paused domains", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.addDomain("beta.com", "send@beta.com", "warmed");

      rotator.setDomainStatus("alpha.com", "paused");

      const sender = rotator.getNextSender();
      expect(sender!.domain).toBe("beta.com");
    });

    it("skips flagged domains", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.setDomainStatus("alpha.com", "flagged");

      expect(rotator.getNextSender()).toBeNull();
    });
  });

  // -------------------------------------------------------------------
  // Send recording
  // -------------------------------------------------------------------
  describe("recordSend", () => {
    it("increments sends_today counter", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.recordSend("alpha.com", "user@test.com", "campaign-1");

      const health = rotator.getDomainHealth(
        "alpha.com"
      ) as import("../types.js").DomainConfig;
      expect(health.sends_today).toBe(1);
    });

    it("throws on unknown domain", () => {
      expect(() =>
        rotator.recordSend("unknown.com", "user@test.com", "c1")
      ).toThrow("Unknown domain: unknown.com");
    });

    it("tracks sends in the send log", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.recordSend("alpha.com", "user@test.com", "campaign-1");

      const log = rotator.getSendLog();
      expect(log).toHaveLength(1);
      expect(log[0].domain).toBe("alpha.com");
      expect(log[0].to_email).toBe("user@test.com");
      expect(log[0].campaign_id).toBe("campaign-1");
    });
  });

  // -------------------------------------------------------------------
  // getDomainHealth
  // -------------------------------------------------------------------
  describe("getDomainHealth", () => {
    it("returns health for a specific domain", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      const health = rotator.getDomainHealth(
        "alpha.com"
      ) as import("../types.js").DomainConfig;

      expect(health.domain).toBe("alpha.com");
      expect(health.sender_email).toBe("send@alpha.com");
      expect(health.status).toBe("warmed");
    });

    it("returns health for all domains when no domain specified", () => {
      rotator.addDomain("alpha.com", "send@alpha.com", "warmed");
      rotator.addDomain("beta.com", "send@beta.com", "warming");

      const all = rotator.getDomainHealth() as import("../types.js").DomainConfig[];
      expect(all).toHaveLength(2);
    });

    it("throws on unknown domain", () => {
      expect(() => rotator.getDomainHealth("nope.com")).toThrow(
        "Unknown domain: nope.com"
      );
    });
  });
});
