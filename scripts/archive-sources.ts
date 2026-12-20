// Ask the Wayback Machine to keep a copy of every page the gigs cite, so a
// source that later moves or dies can still be read as it was:
// https://web.archive.org/web/<YYYYMMDD>/<url> resolves to the nearest copy.
//
//   tsx scripts/archive-sources.ts [--limit N] [--concurrency N]
//
// Best effort. Pages behind a login or a paywall, and sites that block the
// archive's crawler, cannot be saved; they are recorded as failed and left.
// Rerunnable: `data/archive-state.json` (untracked) records each URL's outcome,
// and only URLs without one are attempted.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { loadGigs } from "../src/loaders";
import type { Gig } from "../src/types";

export type ArchiveOutcome = { at: string; snapshot: string } | { at: string; error: string };
export type ArchiveState = Record<string, ArchiveOutcome>;

const USER_AGENT = "source-archiver/1.0";
// A copy this recent is as good as a new one, and far quicker to confirm.
const FRESH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const isArchiveUrl = (url: string) => /^https?:\/\/(web\.)?archive\.org\//.test(url);

// The URLs still to attempt, each once: the pages quoted as role evidence
// first, since those are the ones a citation rests on.
export function pendingUrls(gigs: Gig[], state: ArchiveState): string[] {
  const evidence = gigs.flatMap((g) => (g.role_evidence ? [g.role_evidence.url] : []));
  const sources = gigs.flatMap((g) => g.sources);
  return [...new Set([...evidence, ...sources])].filter((u) => !isArchiveUrl(u) && !state[u]);
}

function snapshotDate(timestamp: string): Date {
  const [, y, m, d] = /^(\d{4})(\d{2})(\d{2})/.exec(timestamp)!;
  return new Date(`${y}-${m}-${d}T00:00:00Z`);
}

async function freshSnapshot(url: string, now: Date): Promise<string | null> {
  const query = new URLSearchParams({ url });
  const res = await fetch(`https://archive.org/wayback/available?${query}`, {
    headers: { "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return null;
  const closest = (await res.json())?.archived_snapshots?.closest;
  if (!closest?.available || closest.status !== "200") return null;
  const age = now.getTime() - snapshotDate(closest.timestamp).getTime();
  return age <= FRESH_DAYS * DAY_MS ? closest.url.replace(/^http:/, "https:") : null;
}

async function save(url: string): Promise<{ snapshot: string } | { error: string }> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(`https://web.archive.org/save/${url}`, {
      headers: { "user-agent": USER_AGENT },
      redirect: "manual",
      signal: AbortSignal.timeout(180_000),
    });
    const location = res.headers.get("location") ?? res.headers.get("content-location");
    if (location?.includes("/web/")) return { snapshot: new URL(location, res.url).href };
    if (res.status !== 429) return { error: `HTTP ${res.status}` };
    await sleep(Number(res.headers.get("retry-after") ?? 60) * 1000 * attempt);
  }
  return { error: "HTTP 429" };
}

async function archive(url: string): Promise<ArchiveOutcome> {
  const now = new Date();
  const at = now.toISOString();
  try {
    const fresh = await freshSnapshot(url, now);
    return fresh ? { at, snapshot: fresh } : { at, ...(await save(url)) };
  } catch (err) {
    return { at, error: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const { values } = parseArgs({
    options: { limit: { type: "string" }, concurrency: { type: "string", default: "2" } },
  });
  const dataDir = resolve(import.meta.dirname, "../data");
  const statePath = resolve(dataDir, "archive-state.json");
  const state: ArchiveState = existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, "utf8"))
    : {};
  const queue = pendingUrls(loadGigs(dataDir), state).slice(
    0,
    values.limit ? Number(values.limit) : undefined,
  );
  console.log(`${queue.length} URLs to archive`);

  let saved = 0;
  let failed = 0;
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const outcome = await archive(url);
      state[url] = outcome;
      writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
      if ("snapshot" in outcome) saved++;
      else failed++;
      console.log(`${"snapshot" in outcome ? "saved " : `failed (${outcome.error})`} ${url}`);
    }
  };
  await Promise.all(Array.from({ length: Number(values.concurrency) }, worker));
  console.log(`Done: ${saved} archived, ${failed} failed`);
}

if (import.meta.main) await main();
