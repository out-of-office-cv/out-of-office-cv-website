// Choose which pollies a find-gigs run researches, and print everything the
// run needs about them as JSON: the roster record and their existing gigs.
//
//   tsx scripts/select-pollies.ts [--limit N] [slug...]
//
// With slugs, those pollies are selected whether or not they are due.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadGigs, loadPollies } from "../src/loaders";
import type { Pollie } from "../src/types";

const DAY_MS = 24 * 60 * 60 * 1000;
export const RECHECK_DAYS = 14;
// No new roles to find, only old ones an earlier search missed.
export const DECEASED_RECHECK_DAYS = 180;

export type FindState = Record<string, string>;

function isDue(pollie: Pollie, lastSearched: string | undefined, now: Date): boolean {
  if (!lastSearched) return true;
  const days = pollie.deathDate ? DECEASED_RECHECK_DAYS : RECHECK_DAYS;
  return now.getTime() - Date.parse(lastSearched) > days * DAY_MS;
}

// Never-searched pollies first, most recently departed ahead of the rest, then
// whoever has waited longest. Ordering by gig count instead starves the pollies
// with the most gigs: the ones with few are due again before a run ever gets
// past them, and they are the least likely to have anything new.
export function selectPollies(
  pollies: Pollie[],
  state: FindState,
  now: Date,
  limit: number,
): Pollie[] {
  const lastSearched = (p: Pollie) => (state[p.slug] ? Date.parse(state[p.slug]) : 0);
  return pollies
    .filter((p) => isDue(p, state[p.slug], now))
    .toSorted(
      (a, b) => lastSearched(a) - lastSearched(b) || b.ceasedDate.localeCompare(a.ceasedDate),
    )
    .slice(0, limit);
}

function main() {
  const { values, positionals } = parseArgs({
    options: { limit: { type: "string", default: "15" } },
    allowPositionals: true,
  });
  const dataDir = resolve(import.meta.dirname, "../data");
  const statePath = resolve(dataDir, "find-state.json");
  const state: FindState = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
  const pollies = loadPollies(dataDir);
  const gigs = loadGigs(dataDir);

  const unknown = positionals.filter((slug) => !pollies.some((p) => p.slug === slug));
  if (unknown.length > 0) throw new Error(`No pollie with slug: ${unknown.join(", ")}`);

  const selected =
    positionals.length > 0
      ? pollies.filter((p) => positionals.includes(p.slug))
      : selectPollies(pollies, state, new Date(), Number(values.limit));

  const output = selected.map(({ photoUrl: _photoUrl, ...pollie }) => ({
    ...pollie,
    lastSearched: state[pollie.slug] ?? null,
    gigs: gigs.filter((g) => g.pollie_slug === pollie.slug),
  }));
  console.log(JSON.stringify(output, null, 2));
}

if (import.meta.main) main();
