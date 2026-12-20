<script lang="ts">
  import { onMount } from "svelte";
  import type { House } from "../types";
  import PollieCombobox, { type PollieOption } from "./PollieCombobox.svelte";

  interface Props {
    decades: string[];
    states: string[];
    parties: string[];
  }

  let { decades, states, parties }: Props = $props();

  interface Entry {
    el: HTMLLIElement;
    section: HTMLElement;
    pollie: PollieOption;
    text: string;
  }

  let searchInput = $state("");
  let houseFilter = $state<House | "">("");
  let stateFilter = $state("");
  let partyFilter = $state("");
  let decadeFilter = $state("");
  let shown = $state<number>();

  // The directory is server-rendered; the entries are read back from it so the
  // page does not carry a second copy of the data as island props.
  let entries = $state.raw<Entry[]>([]);
  const options = $derived(entries.map((entry) => entry.pollie));

  const hasActiveFilters = $derived(
    !!(searchInput || houseFilter || stateFilter || partyFilter || decadeFilter),
  );

  function readEntry(el: HTMLLIElement): Entry {
    const section = el.closest<HTMLElement>(".decade-section")!;
    const name = el.querySelector(".entry-name")!.textContent.trim();
    const { slug = "", party = "", house, state = "", division = "" } = el.dataset;
    return {
      el,
      section,
      pollie: { slug, name, party, house: house as House, division, state },
      text: `${name} ${division} ${state} ${party}`.toLowerCase(),
    };
  }

  function applyFilters() {
    const query = searchInput.toLowerCase().trim();
    const perSection = new Map<HTMLElement, number>();

    for (const { el, section, pollie, text } of entries) {
      const visible =
        (!decadeFilter || section.dataset.decade === decadeFilter) &&
        (!houseFilter || pollie.house === houseFilter) &&
        (!stateFilter || pollie.state === stateFilter) &&
        (!partyFilter || pollie.party === partyFilter) &&
        (!query || text.includes(query));
      el.hidden = !visible;
      perSection.set(section, (perSection.get(section) ?? 0) + (visible ? 1 : 0));
    }

    let total = 0;
    for (const [section, count] of perSection) {
      total += count;
      section.hidden = count === 0;
      section.querySelector("[data-visible-count]")!.textContent = String(count);
      section.querySelector("[data-entry-label]")!.textContent = count === 1 ? "entry" : "entries";
    }
    document.querySelector<HTMLElement>(".empty-state")!.hidden = total > 0;
    shown = total;
  }

  function clearFilters() {
    searchInput = "";
    houseFilter = "";
    stateFilter = "";
    partyFilter = "";
    decadeFilter = "";
    applyFilters();
    // The Clear button is about to unmount; keep focus in the controls.
    document.getElementById("pollie-search")?.focus();
  }

  onMount(() => {
    entries = Array.from(
      document.querySelectorAll<HTMLLIElement>(".decade-section .entry"),
      readEntry,
    );
  });
</script>

<search class="directory-controls">
  <h2 class="directory-heading">The directory</h2>

  <div class="search-wrapper">
    <PollieCombobox
      id="pollie-search"
      label="Search politicians by name, electorate, state or party"
      placeholder="Search by name, electorate, state or party"
      {options}
      large
      bind:value={searchInput}
      oninput={applyFilters}
    />
  </div>

  <div class="filter-row">
    <span class="filter-label caps">Filter</span>
    <select
      bind:value={houseFilter}
      onchange={applyFilters}
      class="filter-select"
      aria-label="Filter by chamber"
    >
      <option value="">All chambers</option>
      <option value="senate">Senators</option>
      <option value="reps">MPs</option>
    </select>

    <select
      bind:value={stateFilter}
      onchange={applyFilters}
      class="filter-select"
      aria-label="Filter by state"
    >
      <option value="">All states</option>
      {#each states as state}
        <option value={state}>{state}</option>
      {/each}
    </select>

    <select
      bind:value={partyFilter}
      onchange={applyFilters}
      class="filter-select"
      aria-label="Filter by party"
    >
      <option value="">All parties</option>
      {#each parties as party}
        <option value={party}>{party}</option>
      {/each}
    </select>

    <select
      bind:value={decadeFilter}
      onchange={applyFilters}
      class="filter-select"
      aria-label="Filter by decade"
    >
      <option value="">All decades</option>
      {#each decades as decade}
        <option value={decade}>{decade}</option>
      {/each}
    </select>

    {#if hasActiveFilters}
      <button type="button" class="btn-link clear-link" onclick={clearFilters}>Clear</button>
    {/if}
  </div>

  <p class="visually-hidden" role="status">
    {#if shown !== undefined}{shown} {shown === 1 ? "entry" : "entries"} shown{/if}
  </p>
</search>

<style>
  .directory-controls {
    display: block;
    margin-bottom: var(--space-2xl);
    padding-bottom: var(--space-lg);
    border-bottom: 1px solid var(--color-rule);
  }

  .search-wrapper {
    margin-bottom: var(--space-md);
  }

  .directory-heading {
    margin-top: 0;
    margin-bottom: var(--space-md);
    font-size: var(--text-h2);
    font-weight: 600;
    letter-spacing: -0.005em;
  }

  .filter-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-sm);
  }

  .filter-label {
    color: var(--color-ink-3);
    margin-right: var(--space-2xs);
  }

  .filter-select {
    font-family: var(--font-sans-stack);
    font-size: var(--text-meta);
    padding: 0.3rem 1.8rem 0.3rem 0.55rem;
    background: transparent;
    color: var(--color-ink-2);
    border: 1px solid var(--color-rule-strong);
    border-radius: var(--radius-sm);
    cursor: pointer;
    width: auto;
    appearance: none;
    background-image:
      linear-gradient(45deg, transparent 50%, var(--color-ink-3) 50%),
      linear-gradient(-45deg, transparent 50%, var(--color-ink-3) 50%);
    background-position:
      calc(100% - 0.8rem) 50%,
      calc(100% - 0.5rem) 50%;
    background-size: 5px 5px;
    background-repeat: no-repeat;
    transition:
      border-color var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }

  .filter-select:hover {
    color: var(--color-ink);
    border-color: var(--color-ink-2);
  }

  .filter-select:focus {
    border-color: var(--color-accent);
    color: var(--color-ink);
  }

  .clear-link {
    margin-left: auto;
    font-family: var(--font-sans-stack);
    font-size: var(--text-caps);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
</style>
