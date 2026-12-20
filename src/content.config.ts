import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { resolve } from "node:path";
import { loadPollies, loadGigs } from "./loaders";
import { countGigsByPollie } from "./utils/gigs";
import type { Gig } from "./types";
import { GigSchema } from "../data/gigs-schema";
import { loadActivityEvents } from "../scripts/build-activity";

const dataDir = resolve(process.cwd(), "data");

const pollies = defineCollection({
  loader: async () => {
    const allPollies = loadPollies(dataDir);
    const allGigs = loadGigs(dataDir);
    const gigCounts = countGigsByPollie(allGigs);

    // Filter rejected gigs out of public surfaces; counts above still see them.
    const visibleGigs = allGigs.filter((g) => g.verification?.decision !== "rejected");
    const gigsByPollie = new Map<string, Gig[]>();
    for (const gig of visibleGigs) {
      const existing = gigsByPollie.get(gig.pollie_slug) || [];
      existing.push(gig);
      gigsByPollie.set(gig.pollie_slug, existing);
    }

    return allPollies.map((pollie) => ({
      id: pollie.slug,
      ...pollie,
      gigCount: gigCounts.get(pollie.slug) ?? { verified: 0, unverified: 0, rejected: 0 },
      gigs: gigsByPollie.get(pollie.slug) || [],
    }));
  },
  schema: z.object({
    slug: z.string(),
    phid: z.string(),
    name: z.string(),
    division: z.string(),
    state: z.string(),
    party: z.string(),
    ceasedDate: z.string(),
    house: z.enum(["senate", "reps"]),
    photoUrl: z.string(),
    gigCount: z.object({
      verified: z.number(),
      unverified: z.number(),
      rejected: z.number(),
    }),
    gigs: z.array(GigSchema),
  }),
});

const activity = defineCollection({
  loader: async () => {
    const events = loadActivityEvents(process.cwd());
    return events.map((e, i) => ({ id: `${e.sha}-${i}`, ...e }));
  },
  schema: z.object({
    sha: z.string(),
    date: z.string(),
    pollie_slug: z.string(),
    role: z.string(),
    organisation: z.string(),
    action: z.enum(["added", "verified", "rejected", "sources-edited", "dates-edited", "removed"]),
    by: z.string(),
    note: z.string().optional(),
  }),
});

export const collections = { pollies, activity };

export { getPolliesByDecade } from "./utils/decade";
