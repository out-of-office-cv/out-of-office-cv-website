import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Pollie, House, Gig } from "./types";
import { parseCSV, slugify, deduplicatePollies } from "./utils";
import { GigsArraySchema } from "../data/gigs-schema";

function buildPhotoUrl(phid: string): string {
  return `https://www.aph.gov.au/api/parliamentarian/${phid}/image`;
}

export function loadPollies(dataDir: string): Pollie[] {
  const csvPath = resolve(dataDir, "pollies.csv");
  if (!existsSync(csvPath)) {
    return [];
  }

  const content = readFileSync(csvPath, "utf-8");
  const rows = parseCSV(content);

  const pollies: Pollie[] = [];
  for (const row of rows.slice(1)) {
    if (!row[1]) continue;

    const ceasedDate = row[5] || "";
    const phid = row[0];

    pollies.push({
      slug: slugify(row[1]),
      phid,
      name: row[1],
      division: row[2] || "",
      state: row[3] || "",
      party: row[4] || "",
      ceasedDate,
      deathDate: row[7] || "",
      house: (row[6] as House) || "reps",
      photoUrl: buildPhotoUrl(phid),
    });
  }

  return deduplicatePollies(pollies);
}

export function loadGigs(dataDir: string): Gig[] {
  const gigsPath = resolve(dataDir, "gigs.json");
  if (!existsSync(gigsPath)) {
    return [];
  }
  const content = readFileSync(gigsPath, "utf-8");
  const parsed = JSON.parse(content);
  return GigsArraySchema.parse(parsed);
}
