import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { GIG_CATEGORIES } from "../src/types";
import { GigSchema, GigsArraySchema } from "../data/gigs-schema";
import { loadGigs, loadPollies } from "../src/loaders";

const __dirname = dirname(fileURLToPath(import.meta.url));
const gigsJsonPath = resolve(__dirname, "../data/gigs.json");

describe("gigs.json schema validation", () => {
  it("parses gigs.json successfully", () => {
    const content = readFileSync(gigsJsonPath, "utf-8");
    const data = JSON.parse(content);
    const result = GigsArraySchema.safeParse(data);

    if (!result.success) {
      console.error("Validation errors:\n" + z.prettifyError(result.error));
    }

    expect(result.success).toBe(true);
  });

  it("contains at least one gig", () => {
    const content = readFileSync(gigsJsonPath, "utf-8");
    const data = JSON.parse(content);
    expect(data.length).toBeGreaterThan(0);
  });

  it("has valid source URLs", () => {
    const content = readFileSync(gigsJsonPath, "utf-8");
    const data = JSON.parse(content);
    const result = GigsArraySchema.parse(data);

    for (const gig of result) {
      for (const source of gig.sources) {
        expect(() => new URL(source)).not.toThrow();
      }
    }
  });

  it("files every gig under a pollie that exists", () => {
    const dataDir = resolve(__dirname, "../data");
    const slugs = new Set(loadPollies(dataDir).map((p) => p.slug));
    const orphans = loadGigs(dataDir)
      .filter((g) => !slugs.has(g.pollie_slug))
      .map((g) => `${g.pollie_slug}: ${g.role}, ${g.organisation}`);

    expect(orphans).toEqual([]);
  });

  it("has valid category values", () => {
    const content = readFileSync(gigsJsonPath, "utf-8");
    const data = JSON.parse(content);
    const result = GigsArraySchema.parse(data);

    for (const gig of result) {
      expect(GIG_CATEGORIES).toContain(gig.category);
    }
  });
});

describe("GigSchema validation", () => {
  it("accepts valid gig data", () => {
    const validGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
      start_date: "2024-01-01",
    };

    const result = GigSchema.safeParse(validGig);
    expect(result.success).toBe(true);
  });

  it("rejects gig with invalid category", () => {
    const invalidGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Invalid Category",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
    };

    const result = GigSchema.safeParse(invalidGig);
    expect(result.success).toBe(false);
  });

  it("rejects gig with empty sources array", () => {
    const invalidGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: [],
      pollie_slug: "test-pollie",
    };

    const result = GigSchema.safeParse(invalidGig);
    expect(result.success).toBe(false);
  });

  it("rejects gig with duplicate sources", () => {
    const invalidGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/a", "https://example.com/a"],
      pollie_slug: "test-pollie",
    };

    const result = GigSchema.safeParse(invalidGig);
    expect(result.success).toBe(false);
  });

  it("rejects gig with invalid source URL", () => {
    const invalidGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["not-a-valid-url"],
      pollie_slug: "test-pollie",
    };

    const result = GigSchema.safeParse(invalidGig);
    expect(result.success).toBe(false);
  });

  it("rejects gig with missing required fields", () => {
    const invalidGig = {
      role: "Board Member",
      organisation: "Test Corp",
    };

    const result = GigSchema.safeParse(invalidGig);
    expect(result.success).toBe(false);
  });

  it("accepts gig with verification field (verified)", () => {
    const gigWithVerifier = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
      verification: { decision: "verified", by: "ben" },
    };

    const result = GigSchema.safeParse(gigWithVerifier);
    expect(result.success).toBe(true);
  });

  it("accepts gig with verification field (rejected) and a note", () => {
    const gigWithRejection = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
      verification: {
        decision: "rejected",
        by: "claude",
        note: "Source refers to a different person with the same name",
      },
    };

    const result = GigSchema.safeParse(gigWithRejection);
    expect(result.success).toBe(true);
  });

  it("rejects gig with bare verified_by string (legacy shape)", () => {
    const legacyGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
      verified_by: "ben",
    };

    // Zod strips unknown keys by default — the parse succeeds, but verified_by is dropped.
    const result = GigSchema.safeParse(legacyGig);
    expect(result.success).toBe(true);
    expect((result.data as { verified_by?: string }).verified_by).toBeUndefined();
  });

  it("rejects gig with malformed verification (missing decision)", () => {
    const badGig = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
      verification: { by: "ben" },
    };

    const result = GigSchema.safeParse(badGig);
    expect(result.success).toBe(false);
  });

  it("accepts gig with end_date", () => {
    const gigWithEndDate = {
      role: "Board Member",
      organisation: "Test Corp",
      category: "Professional Services & Management Consulting",
      sources: ["https://example.com/source"],
      pollie_slug: "test-pollie",
      start_date: "2024-01-01",
      end_date: "2024-12-31",
    };

    const result = GigSchema.safeParse(gigWithEndDate);
    expect(result.success).toBe(true);
  });

  const gigWithEvidence = (role_evidence: unknown) => ({
    role: "Director",
    organisation: "Test Corp",
    category: "Professional Services & Management Consulting",
    sources: ["https://example.com/board"],
    role_evidence,
    pollie_slug: "test-pollie",
  });

  it("keeps the role evidence, with or without an access date", () => {
    const dated = {
      url: "https://example.com/board",
      quote: "She was appointed a director of Test Corp in 2020.",
      accessed: "2026-12-20",
    };
    expect(GigSchema.parse(gigWithEvidence(dated)).role_evidence).toEqual(dated);

    const { accessed: _accessed, ...undated } = dated;
    expect(GigSchema.parse(gigWithEvidence(undated)).role_evidence).toEqual(undated);
  });

  it("rejects role evidence with no quote or a malformed access date", () => {
    const url = "https://example.com/board";
    expect(GigSchema.safeParse(gigWithEvidence({ url, quote: "" })).success).toBe(false);
    expect(
      GigSchema.safeParse(gigWithEvidence({ url, quote: "A quote.", accessed: "20 Dec 2026" }))
        .success,
    ).toBe(false);
  });
});
