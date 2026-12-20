import { z } from "zod";
import { GIG_CATEGORIES } from "../src/types";

export const VerificationSchema = z.object({
  decision: z.enum(["verified", "rejected"]),
  by: z.string().min(1),
  note: z.string().optional(),
});

// The citation a gig stands on if its link dies: which source states the role,
// the sentence that states it, copied from the page, and the day the page was
// read. `url` is one of the gig's `sources`.
export const RoleEvidenceSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  quote: z.string().min(1),
  accessed: z.iso.date().optional(),
});

export const GigSchema = z.object({
  role: z.string().min(1),
  organisation: z.string().min(1),
  category: z.enum(GIG_CATEGORIES),
  // Sources are rendered as links, so only web URLs: `z.url()` alone would
  // accept `javascript:` and `data:`.
  sources: z
    .array(z.url({ protocol: /^https?$/ }))
    .min(1)
    .refine((urls) => new Set(urls).size === urls.length, {
      message: "sources must not contain duplicate URLs",
    }),
  role_evidence: RoleEvidenceSchema.optional(),
  verification: VerificationSchema.optional(),
  pollie_slug: z.string().min(1),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
});

export const GigsArraySchema = z.array(GigSchema);

export type GigFromSchema = z.infer<typeof GigSchema>;
