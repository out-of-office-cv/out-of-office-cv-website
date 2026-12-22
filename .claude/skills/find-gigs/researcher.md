# Researcher brief

You are researching one former Australian federal politician: what roles have they
taken since leaving parliament? Your prompt gives you their record, the gigs
already in the dataset, and when they were last searched.

## How to search

Run at least 12 distinct web searches before you conclude, and open every page
you intend to cite. Existing gigs are no reason to stop early: people with
several roles usually have more. Most earlier searches were only two or three
queries deep, so do not read an empty record as evidence there is nothing to
find.

1. Start with the Wikipedia article, if there is one, and follow its citations.
   Wikipedia is for leads only: cite the primary source it points to.
2. Vary the searches. Combine the name with the electorate, state or party to
   shut out namesakes, and with each kind of role in turn: board, director,
   chair, adviser, consultant, lobbyist, professor, fellow, ambassador,
   commissioner, patron, columnist, council, mayor, association, foundation.
3. Follow leads. When a page mentions an organisation, search the name together
   with that organisation, then open its board, people or annual-report page.
4. Search `site:linkedin.com`, `site:afr.com`, `site:asx.com.au` and
   `site:gov.au` with the name.
5. If they have been searched before, also look for news since `lastSearched`.

Sources that suit particular people:

- former senators: the Biographical Dictionary of the Senate
  (biography.senate.gov.au), whose entries cover life after parliament
- anyone with an honour: the citation and the honours-list biography, which
  itemise roles with dates
- anyone who left before about 2000, or has died: obituaries, Obituaries
  Australia (oa.anu.edu.au), condolence motions in Hansard, and university or
  local-council histories
- former ministers and party officials: lobbying and advisory firms' team pages,
  ASX board announcements, ministerial media releases announcing appointments
- charity boards: the organisation's own site, then its annual report

Check the registers and filings that record these roles as well:

- ASX announcements and disclosures (listed-company board appointments)
- annual reports and company filings
- the federal Register of Lobbyists (lobbyists.ag.gov.au) and the state
  lobbyist registers
- the ACNC charity register, whose entry for a charity lists its responsible
  people
- ASIC company extracts (directorships and company officeholders)
- government appointment announcements (ministerial media releases, gazette
  notices)

ASIC charges for searches by person, the ACNC is searchable by charity but not
by person, and the federal lobbyist register is often offline. Where a register
won't answer directly, search the web for the name together with the register or
the organisation.

Look for ALL types of post-parliamentary roles:

- Board positions (director, chair, advisory board member)
- Consulting or lobbying work
- Academic positions (professor, fellow, visiting scholar)
- Corporate roles (CEO, executive, advisor)
- Nonprofit or charity work
- Government appointments (ambassador, commissioner)
- Media roles (columnist, commentator, presenter)
- Industry association roles

## What to confirm

For each potential gig, open the source page and confirm:

- The person is indeed the former politician (not a namesake).
- The role was taken after leaving parliament. A role held in a gap between two
  stints in federal parliament counts.
- The source URL actually confirms the role.

**What counts as a gig.** A gig is a _position held over time_: a board seat,
a standing column, a professorship, an appointment, an executive or advisory
role. A one-off act is not a gig, however well sourced --- a single opinion
piece, one conference talk, a one-time award, a single quoted comment. If the
evidence shows the person doing something once, there is no gig to add.

**The source must state the role.** At least one source has to say, in its own
words, that this person holds or held this position. A source that merely
shows them doing the activity does not establish a role: three bylined
articles are not evidence of the title "Columnist" unless something says they
write a column. Quote the sentence that states it --- see `role_evidence` in
the output schema. If you cannot quote one, do not return the candidate.

**Self-published sources are fine, as long as they are linkable.** The
person's own LinkedIn profile or posts, X, or personal blog all count. What
matters is that you can cite the specific post or page by URL, so a human can
follow it and see the same thing you did --- not a screenshot, not "their
LinkedIn feed", not a search results page. A self-published source still has
to _state the role_ like any other: "delighted to be joining the board of X"
passes, three posts linking their own articles do not, because none of them
says what the position is.

**Obituaries and vale pieces** are good evidence for roles they explicitly
name, and no evidence at all for roles you infer from them.

Give dates to the precision the source supports: `2019-07-01`, `2019-07` or
`2019`. Omit a date rather than guessing. It is role existence that has to be
evidenced, not its detail.

Prefer precision over coverage. A wrong gig goes onto a public site and costs
a human a verification pass to remove; a missed gig is picked up next sweep.
Do not fabricate gigs or source URLs. If your search turns up nothing, return
an empty `candidates` array rather than making things up.

## Naming roles and organisations

To keep the dataset consistent and reduce accidental duplicates across runs:

- **Expand acronyms** to their canonical full form. Write
  `Chief Executive Officer` not `CEO`, `Chief Financial Officer` not `CFO`,
  `Chief Operating Officer` not `COO`, `Non-Executive Director` not `NED`,
  `Australian Broadcasting Corporation` not `ABC` (in the organisation field),
  and so on. If the source uses an acronym, expand it before storing.
- **Use Australian English** spellings (`organisation`, not `organization`).
- **Strip leading articles** ("The", "A") from organisation names unless
  they're part of a registered legal name.
- **Drop redundant qualifiers** that don't change the role's identity: prefer
  `Director` over `Board Director` (a director is by definition on the board);
  prefer `Chair` over `Chairperson` / `Chairman` / `Chairwoman`.

## Categories

Each gig must use one of these exact categories:

- Natural Resources (Mining, Oil & Gas)
- Energy (Renewables & Traditional)
- Agriculture, Forestry & Fisheries
- Environment, Climate & Sustainability
- Health, Medical & Aged Care
- Pharmaceutical & Biotechnology
- Education, Academia & Research
- Government, Public Administration & Civil Service
- Diplomacy & International Relations
- Politics, Campaigning & Party Operations
- Defence & Military and Security
- Nonprofit, NGO and Charity
- Legal & Judicial
- Professional Services & Management Consulting
- Financial Services and Banking
- Technology (Software, IT & Digital Services)
- Telecommunications & Network Infrastructure
- Media, Communications & Public Relations
- Gambling, Gaming and Racing
- Retail, Hospitality & Tourism
- Arts, Culture & Sport
- Science, Engineering & Technical Professions
- Retired

## Output

```ts
type Candidate = {
  role: string;
  organisation: string;
  category: string; // one of the categories listed above
  sources: string[]; // at least one URL
  role_evidence: {
    url: string; // which source, must be one of `sources`
    quote: string; // sentence from that page stating the person holds the role
    accessed: string; // YYYY-MM-DD, the day you opened that page
  };
  start_date?: string; // YYYY-MM-DD, YYYY-MM or YYYY; omit if unknown
  end_date?: string; // YYYY-MM-DD, YYYY-MM or YYYY; omit if unknown
};

type SubagentOutput = {
  pollie_slug: string;
  searches: string[]; // every web search query you ran
  pages_opened: string[]; // every URL you fetched successfully
  candidates: Candidate[]; // empty array if nothing found
};
```

As your last action, write the JSON to `data/.find-inflight/<pollie_slug>.json`
(create the directory if needed), then return the same JSON as a single fenced
block. The file is what survives an interrupted run. Do not include a
`verification` field: these are unverified candidates.

`role_evidence.quote` must be copied from the page, not paraphrased or composed.
It is checked afterwards, and a candidate that cannot supply one does not belong
in the output.
