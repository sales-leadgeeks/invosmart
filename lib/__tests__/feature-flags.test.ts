import type { FeatureFlag } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/lib/db";
import { getFlag, targetIds } from "@/lib/feature-flags";

vi.mock("@/lib/db", () => ({ db: { featureFlag: { findUnique: vi.fn() } } }));

const createMockFlag = (overrides: Partial<FeatureFlag> = {}): FeatureFlag => ({
  id: "ff-1",
  key: "test_flag",
  name: "Test Flag",
  description: null,
  enabled: true,
  targetTenants: null,
  targetUsers: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe("Feature Flags System", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getFlag evaluation logic", () => {
    it("returns default true for known flag 'bayesian_ab_overlay' if not found in DB", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(null);

      const result = await getFlag("bayesian_ab_overlay");
      expect(result).toBe(true);
      expect(db.featureFlag.findUnique).toHaveBeenCalledWith({
        where: { key: "bayesian_ab_overlay" },
      });
    });

    it("returns default false for unknown flag if not found in DB", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(null);

      const result = await getFlag("unknown_feature_xyz");
      expect(result).toBe(false);
    });

    it("returns true if flag is enabled globally in DB", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(
        createMockFlag({ key: "new_checkout", name: "New Checkout UI", enabled: true })
      );

      const result = await getFlag("new_checkout");
      expect(result).toBe(true);
    });

    it("returns false if flag is disabled in DB and no target scope matches", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(
        createMockFlag({ key: "new_checkout", name: "New Checkout UI", enabled: false })
      );

      const result = await getFlag("new_checkout", { tenantId: "tenant-999" });
      expect(result).toBe(false);
    });

    it("returns true if flag is disabled globally BUT matches targetTenants in context", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(
        createMockFlag({
          key: "beta_feature",
          name: "Beta Feature",
          enabled: false,
          targetTenants: ["tenant-alpha", "tenant-beta"],
        })
      );

      const resultMatched = await getFlag("beta_feature", { tenantId: "tenant-alpha" });
      expect(resultMatched).toBe(true);
    });

    it("returns false if flag is disabled globally and targetTenants does NOT match context", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(
        createMockFlag({
          key: "beta_feature",
          name: "Beta Feature",
          enabled: false,
          targetTenants: ["tenant-alpha"],
        })
      );

      const resultUnmatched = await getFlag("beta_feature", { tenantId: "tenant-gamma" });
      expect(resultUnmatched).toBe(false);
    });

    it("returns true if flag is disabled globally BUT matches targetUsers in context", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(
        createMockFlag({
          key: "vip_dashboard",
          name: "VIP Dashboard",
          enabled: false,
          targetUsers: ["user-100", "user-200"],
        })
      );

      const resultUserMatched = await getFlag("vip_dashboard", { userId: "user-200" });
      expect(resultUserMatched).toBe(true);
    });

    it("returns false if flag is disabled globally and targetUsers does NOT match context", async () => {
      vi.mocked(db.featureFlag.findUnique).mockResolvedValueOnce(
        createMockFlag({
          key: "vip_dashboard",
          name: "VIP Dashboard",
          enabled: false,
          targetUsers: ["user-100"],
        })
      );

      const resultUserUnmatched = await getFlag("vip_dashboard", { userId: "user-300" });
      expect(resultUserUnmatched).toBe(false);
    });

    it("handles DB error gracefully by returning default fallback", async () => {
      vi.mocked(db.featureFlag.findUnique).mockRejectedValueOnce(new Error("DB Connection Error"));

      const result = await getFlag("bayesian_ab_overlay");
      expect(result).toBe(true);
    });
  });

  it("reads target lists that older versions stored as text", () => {
    expect(targetIds(["a", "b"])).toEqual(["a", "b"]);
    expect(targetIds('["a","b"]')).toEqual(["a", "b"]);
    expect(targetIds("a")).toEqual(["a"]);
    expect(targetIds(null)).toEqual([]);
  });
});
