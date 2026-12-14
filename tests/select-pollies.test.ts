import { describe, expect, it } from "vitest";
import { selectPollies } from "../scripts/select-pollies";
import type { Pollie } from "../src/types";

const now = new Date("2026-12-15T00:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

function pollie(slug: string, fields: Partial<Pollie> = {}): Pollie {
  return {
    slug,
    phid: slug,
    name: slug,
    division: "",
    state: "NSW",
    party: "ALP",
    ceasedDate: "2010-01-01",
    deathDate: "",
    house: "reps",
    photoUrl: "",
    ...fields,
  };
}

const select = (pollies: Pollie[], state: Record<string, string>, limit = 10) =>
  selectPollies(pollies, state, now, limit).map((p) => p.slug);

describe("selectPollies", () => {
  it("puts never-searched pollies first, then the longest waiting", () => {
    const pollies = [pollie("recent"), pollie("stale"), pollie("new")];
    expect(select(pollies, { recent: daysAgo(20), stale: daysAgo(110) })).toEqual([
      "new",
      "stale",
      "recent",
    ]);
  });

  it("orders never-searched pollies by most recent departure", () => {
    const pollies = [pollie("older"), pollie("newer", { ceasedDate: "2026-11-25" })];
    expect(select(pollies, {})).toEqual(["newer", "older"]);
  });

  it("leaves out pollies searched within the recheck window", () => {
    expect(select([pollie("a"), pollie("b")], { a: daysAgo(13), b: daysAgo(15) })).toEqual(["b"]);
  });

  it("rechecks deceased pollies far less often", () => {
    const pollies = [
      pollie("due", { deathDate: "2001-01-01" }),
      pollie("not-due", { deathDate: "2001-01-01" }),
    ];
    expect(select(pollies, { due: daysAgo(181), "not-due": daysAgo(100) })).toEqual(["due"]);
  });

  it("stops at the limit", () => {
    expect(select([pollie("a"), pollie("b")], {}, 1)).toHaveLength(1);
  });
});
