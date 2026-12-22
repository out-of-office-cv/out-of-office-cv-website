// Ask the Wayback Machine to keep a copy of every page the gigs cite, so a
// source that later moves or dies can still be read as it was:
// https://web.archive.org/web/<YYYYMMDD>/<url> resolves to the nearest copy.
//
//   tsx scripts/archive-sources.ts [--limit N] [--concurrency N]
//
// Best effort. Pages behind a login or a paywall, and sites that block the
// archive's crawler, cannot be saved; they are recorded as failed and left.
// Rerunnable: `data/archive-state.json` (untracked) records each URL's outcome.
// A saved URL is done; a failed one is tried again on later runs, three times
// in all.
//
// The archive throttles anonymous saves after a couple of hundred, answering
// HTTP 520 within a second, the same status it gives for a page it could not
// capture. A run of failures is therefore read as throttling: the run stops and
// forgets that streak, so a later run tries those URLs again. A request that
// gets no answer at all says nothing about the page, and is never recorded.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { loadGigs } from "../src/loaders";
import type { Gig } from "../src/types";

export type ArchiveOutcome =
  | { at: string; snapshot: string }
  | { at: string; error: string; attempts: number };
export type ArchiveState = Record<string, ArchiveOutcome>;

const USER_AGENT = "source-archiver/1.0";
// A copy this recent is as good as a new one, and far quicker to confirm.
const FRESH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const THROTTLED_STREAK = 10;

const settled = (o: ArchiveOutcome | undefined) =>
  o !== undefined && ("snapshot" in o || o.attempts >= MAX_ATTEMPTS);

const isArchiveUrl = (url: string) => /^https?:\/\/(web\.)?archive\.org\//.test(url);

// The URLs still to attempt, each once: the pages quoted as role evidence
// first, since those are the ones a citation rests on.
export function pendingUrls(gigs: Gig[], state: ArchiveState): string[] {
  const evidence = gigs.flatMap((g) => (g.role_evidence ? [g.role_evidence.url] : []));
  const sources = gigs.flatMap((g) => g.sources);
  return [...new Set([...evidence, ...sources])].filter(
    (u) => !isArchiveUrl(u) && !settled(state[u]),
  );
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

type Unreachable = { unreachable: string };

async function archive(
  url: string,
  before: ArchiveOutcome | undefined,
): Promise<ArchiveOutcome | Unreachable> {
  const now = new Date();
  const at = now.toISOString();
  const attempts = (before && "attempts" in before ? before.attempts : 0) + 1;
  try {
    const fresh = await freshSnapshot(url, now);
    if (fresh) return { at, snapshot: fresh };
    const saved = await save(url);
    return "snapshot" in saved ? { at, ...saved } : { at, ...saved, attempts };
  } catch (err) {
    return { unreachable: err instanceof Error ? err.message : String(err) };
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
  // The failures since the last save, each with the outcome it replaced.
  let streak: [string, ArchiveOutcome | undefined][] = [];
  const throttled = () => streak.length >= THROTTLED_STREAK;
  const write = () => writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
  const worker = async () => {
    while (!throttled()) {
      const url = queue.shift();
      if (!url) break;
      const before = state[url];
      const outcome = await archive(url, before);
      if ("unreachable" in outcome) {
        failed++;
        streak.push([url, before]);
        console.log(`no answer (${outcome.unreachable}) ${url}`);
        continue;
      }
      state[url] = outcome;
      write();
      if ("snapshot" in outcome) {
        saved++;
        streak = [];
      } else {
        failed++;
        streak.push([url, before]);
      }
      console.log(`${"snapshot" in outcome ? "saved " : `failed (${outcome.error})`} ${url}`);
    }
  };
  await Promise.all(Array.from({ length: Number(values.concurrency) }, worker));
  if (throttled()) {
    for (const [url, before] of streak) {
      if (before) state[url] = before;
      else delete state[url];
    }
    write();
    failed -= streak.length;
    console.log(`Stopped: ${streak.length} failures in a row, the archive is throttling`);
  }
  console.log(`Done: ${saved} archived, ${failed} failed, ${queue.length + streak.length} left`);
}

if (import.meta.main) await main();
