---
name: find-gigs
description: >
  Searches the internet for post-parliamentary gigs/roles for Australian
  politicians and adds verified candidates to data/gigs.json. Use when finding
  new gigs, searching for politician jobs after parliament, or adding roles to
  the dataset.
disable-model-invocation: true
argument-hint: "[pollie-slug...]"
allowed-tools: Read, Grep, Glob, Bash, WebSearch, WebFetch, Task
---

# Find post-parliamentary gigs

Per-pollie web research happens in parallel subagents; you handle selection,
dedup, and write-back. Each subagent banks its findings in
`data/.find-inflight/<slug>.json` first, so a run that stops early loses at most
the pollies still in flight. Results land in `data/gigs.json` for human
verification.

## Step 0: merge leftover sidecars

`data/.find-inflight/` holds one JSON file per pollie whose research finished
but whose findings had not been merged when a run stopped. The directory is
untracked, so those files are still there on the next run.

If any are present, merge them now, before selection: Steps 3 to 5 handle them
exactly as they handle a sidecar written this run. Doing it first is what stops
those pollies being picked and researched a second time, since merging is what
records them in `find-state.json`.

If the directory is missing or empty, carry on.

## Step 1: select target politicians

Run `pnpm -s exec tsx scripts/select-pollies.ts`. It prints up to 15 pollies as
JSON, each with its roster record, `lastSearched` and existing gigs. If the
invocation supplied one or more pollie slugs (e.g.
`/find-gigs christopher-pyne`), pass them as arguments and only those are
selected, due or not. Read them off the invocation line as given: do not expect
them to have been substituted into this file.

Use the script's selection and order as they are. Its comments explain the
rules.

Print the selection (slug, last searched, current gig count) before dispatching.

## Step 2: dispatch one subagent per pollie in parallel

Dispatch one subagent per pollie, concurrently. Do not set a model on them: they
inherit this run's, which the caller chooses.

The research brief is `.claude/skills/find-gigs/researcher.md`. Each subagent
prompt is:

- an instruction to read that file in full, by absolute path, and follow it
- that pollie's JSON object from Step 1, unabridged

Do not summarise the brief, restate parts of it, or add a budget or a request to
be quick: subagents given a shortened prompt stop after two or three searches.

## Step 3: collect findings

For each pollie dispatched this run and each leftover sidecar found in Step 0:

- Read `data/.find-inflight/<slug>.json`. Fall back to the subagent's returned
  fenced JSON block only when the sidecar is missing.
- Parse the JSON.
- Validate against the schema in `researcher.md`. Drop entire subagent outputs that fail to parse;
  log which slugs were dropped.
- A subagent that returns nothing parseable causes that pollie to be skipped,
  not the whole run aborted.

If an output lists fewer than 8 `searches`, dispatch that pollie once more, with
the earlier `searches` and `candidates` included so the second pass covers new
ground, and merge the two sets of candidates. Never a third time.

Attach `pollie_slug` (from the wrapper) to each candidate before passing to
Step 4.

## Step 3a: evidence screen

Before deduplicating, drop any candidate that fails the bar the subagents were
given. Judge from `role_evidence` and `sources`, not from how plausible the gig
sounds:

- **No usable evidence.** `role_evidence` missing, `quote` empty, or `url` not
  present in `sources`.
- **Quote does not state a role.** It describes an action, an opinion or an
  event rather than a position held: an op-ed byline, "spoke at", "wrote in",
  "was awarded". A quote naming the position ("was appointed a director of",
  "chairs the board of", "writes a weekly column for") passes.
- **Not linkable.** A source that is not a URL a human can open to the specific
  post or page. Self-published sources are fine --- the person's own LinkedIn
  posts count --- provided they are cited this way.
- **One-off act.** The evidence covers a single dated occurrence and nothing
  suggests an ongoing position.

Print a "Screened out" section listing each drop with its pollie, role,
organisation and which rule caught it. Those lines go into the cron log, and are
how a bar that is too tight gets noticed --- if a run screens out most of what
it found, say so in the summary rather than silently shrinking.

Screening is not dedup: a screened candidate is discarded, not flagged.

## Step 4: orchestrator dedup (tiered)

For each candidate, compare against every existing gig in `data/gigs.json` with
the same `pollie_slug`. Apply the strongest signal that matches:

**Tier 1 --- hard skip (do not add).** Almost certainly the same gig as an
existing entry:

- Same organisation AND any source URL appears in both gigs (exact URL match).
- Same organisation AND the role matches after normalisation. Normalisation:
  lowercase, expand common acronyms (`ceo` ↔ `chief executive officer`, `cfo` ↔
  `chief financial officer`, `coo` ↔ `chief operating officer`, `ned` ↔
  `non-executive director`), strip leading qualifiers (`board`, `senior`,
  `acting`, `interim`, `deputy`), and treat `chair` / `chairperson` / `chairman`
  / `chairwoman` as equivalent.
- Same organisation AND same `start_date` (or both missing a `start_date` but
  the start year inferred from sources is the same).

**Tier 2 --- flag for human review (still add, but list under "Possible
duplicates" in the run summary).** A weaker signal worth a sanity-check:

- Same organisation AND any source domain (e.g. `foodbank.org.au`) appears in
  both gigs, even if the URL paths differ.
- Same organisation AND the role is unrelated/different on its face (e.g. pollie
  was Director then later Chair) --- usually a legitimate second gig, but worth
  confirming it isn't a re-announcement of the same role.

**Tier 3 --- skip silently.** An existing entry has
`verification.decision === "rejected"` --- already reviewed and dismissed; do
not re-add even if the role/organisation match.

Print a clear "Duplicate report" section listing every Tier 1 skip and every
Tier 2 flag with the reason and the existing-gig key (`role @ organisation`).
This goes into the cron log, where the human reviewer can find it when triaging
the PR.

## Step 5: write to data file

`data/find-state.json` is untracked, so git cannot restore it if validation
fails later. Copy it to `data/find-state.json.bak` before writing anything.

Merge one pollie at a time, finishing each completely before starting the next,
so a run that stops midway leaves whole pollies done rather than losing
everything. For each pollie in turn:

1. Read the current `data/gigs.json`.
2. Append that pollie's non-duplicate, non-rejected candidates.
3. Write the updated array back (pretty-printed with 2-space indent, trailing
   newline).
4. Record `slug: <ISO-timestamp>` in `data/find-state.json`, whether or not
   anything was found for them. Preserve existing entries. Write with
   `JSON.stringify(state, null, 2) + "\n"`.

Leave the sidecars in place until Step 6 has passed.

## Step 6: validate

Run `pnpm build`.

If it passes, delete every sidecar merged in Step 5 and the
`data/find-state.json.bak` backup.

If it fails, restore `data/gigs.json` with `git checkout -- data/gigs.json` and
`data/find-state.json` from the backup, leave the sidecars where they are so the
next run can retry them, and abort.

## Step 7: print summary

Per pollie:

- Searches run, pages opened: N, N
- Candidates returned: N
- Screened out on evidence (Step 3a): N
- Added: N
- Tier 1 skipped (hard duplicates): N
- Tier 2 flagged (possible duplicates): N

Then a totals line. If screened-out exceeds added across the run, say so
explicitly --- either the bar is mis-tuned or the subagents are not reading it.

## Boundaries

- Do not commit the changes --- the calling script handles git operations.
- Use Australian English in all communication.
