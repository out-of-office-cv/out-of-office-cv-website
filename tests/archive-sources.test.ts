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

  it("leaves out pages already attempted and pages that are archive copies", () => {
    const gigs = [
      gig([
        "https://a.example/saved",
        "https://b.example/failed",
        "https://web.archive.org/web/2020/https://d.example/",
        "https://e.example/new",
      ]),
    ];
    const state = {
      "https://a.example/saved": {
        at: "2026-12-20T00:00:00Z",
        snapshot: "https://web.archive.org/web/1/x",
      },
      "https://b.example/failed": { at: "2026-12-20T00:00:00Z", error: "HTTP 403" },
    };
    expect(pendingUrls(gigs, state)).toEqual(["https://e.example/new"]);
  });
});
