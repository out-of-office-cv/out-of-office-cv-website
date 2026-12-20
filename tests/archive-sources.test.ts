import { describe, expect, it } from "vitest";
import { pendingUrls } from "../scripts/archive-sources";
import type { Gig } from "../src/types";

function gig(sources: string[], evidenceUrl?: string): Gig {
  return {
    role: "Director",
    organisation: "Test Corp",
    category: "Retired",
    sources,
    pollie_slug: "test-pollie",
    ...(evidenceUrl
      ? { role_evidence: { url: evidenceUrl, quote: "A director of Test Corp." } }
      : {}),
  };
}

describe("pendingUrls", () => {
  it("lists each cited page once, the quoted evidence pages first", () => {
    const gigs = [
      gig(["https://a.example/bio", "https://b.example/board"]),
      gig(["https://a.example/bio", "https://c.example/report"], "https://c.example/report"),
    ];
    expect(pendingUrls(gigs, {})).toEqual([
      "https://c.example/report",
      "https://a.example/bio",
      "https://b.example/board",
    ]);
  });

  it("leaves out saved pages, pages that failed three times and archive copies", () => {
    const at = "2026-12-20T00:00:00Z";
    const gigs = [
      gig([
        "https://a.example/saved",
        "https://b.example/failed-for-good",
        "https://c.example/failed-once",
        "https://web.archive.org/web/2020/https://d.example/",
        "https://e.example/new",
      ]),
    ];
    const state = {
      "https://a.example/saved": { at, snapshot: "https://web.archive.org/web/1/x" },
      "https://b.example/failed-for-good": { at, error: "HTTP 520", attempts: 3 },
      "https://c.example/failed-once": { at, error: "HTTP 520", attempts: 1 },
    };
    expect(pendingUrls(gigs, state)).toEqual([
      "https://c.example/failed-once",
      "https://e.example/new",
    ]);
  });
});
