<script lang="ts">
  import { onMount } from "svelte";

  interface Props {
    actions: string[];
    bys: string[];
    total: number;
  }

  let { actions, bys, total }: Props = $props();

  interface Row {
    el: HTMLLIElement;
    text: string;
  }

  let search = $state("");
  let actionFilter = $state(new Set<string>());
  let byFilter = $state(new Set<string>());
  let newestFirst = $state(true);
  let shown = $state<number>();

  // The list is server-rendered, newest first; the rows are read back from it
  // so the page does not carry a second copy of the data as island props.
  let list: HTMLOListElement;
  let rows: Row[] = [];

  function applyFilters() {
    const query = search.toLowerCase().trim();
    let count = 0;
    for (const { el, text } of rows) {
      const visible =
        (actionFilter.size === 0 || actionFilter.has(el.dataset.action ?? "")) &&
        (byFilter.size === 0 || byFilter.has(el.dataset.by ?? "")) &&
        (!query || text.includes(query));
      el.hidden = !visible;
      if (visible) count++;
    }
    shown = count;
  }

  function toggled(set: Set<string>, value: string): Set<string> {
    const next = new Set(set);
    if (!next.delete(value)) next.add(value);
    return next;
  }

  function reverseOrder() {
    newestFirst = !newestFirst;
    rows.reverse();
    list.replaceChildren(...rows.map((row) => row.el));
  }

  onMount(() => {
    list = document.querySelector<HTMLOListElement>(".event-list")!;
    rows = Array.from(list.querySelectorAll<HTMLLIElement>(".event"), (el) => ({
      el,
      text: [".event-pollie", ".event-gig"]
        .map((selector) => el.querySelector(selector)!.textContent)
        .join(" ")
        .toLowerCase(),
    }));
  });
</script>

<search class="controls-section">
  <div class="controls">
    <label for="activity-search" class="visually-hidden">Filter activity</label>
    <input
      id="activity-search"
      type="search"
      bind:value={search}
      oninput={applyFilters}
      placeholder="Search by politician, role, organisation…"
      class="search"
      autocomplete="off"
    />
    <button type="button" class="sort-btn" onclick={reverseOrder}>
      Date <span aria-hidden="true">{newestFirst ? "↓" : "↑"}</span>
      <span class="visually-hidden">, {newestFirst ? "newest" : "oldest"} first</span>
    </button>
  </div>

  <div class="filter-row" role="group" aria-labelledby="activity-filter-action">
    <span class="caps filter-label" id="activity-filter-action">Action</span>
    {#each actions as action}
      <button
        type="button"
        class="chip"
        aria-pressed={actionFilter.has(action)}
        onclick={() => {
          actionFilter = toggled(actionFilter, action);
          applyFilters();
        }}
      >
        {action}
      </button>
    {/each}
  </div>

  <div class="filter-row" role="group" aria-labelledby="activity-filter-by">
    <span class="caps filter-label" id="activity-filter-by">By</span>
    {#each bys as by}
      <button
        type="button"
        class="chip"
        aria-pressed={byFilter.has(by)}
        onclick={() => {
          byFilter = toggled(byFilter, by);
          applyFilters();
        }}
      >
        {by}
      </button>
    {/each}
  </div>

  <p class="count" role="status">{shown ?? total} of {total}</p>
</search>

<style>
  .controls-section {
    display: block;
    max-width: var(--measure-wide);
  }

  .controls {
    display: flex;
    gap: var(--space-md);
    align-items: baseline;
    margin-bottom: var(--space-md);
    padding-bottom: var(--space-sm);
    border-bottom: 1px solid var(--color-rule);
  }

  .search {
    flex: 1;
    background: transparent;
    border: none;
    border-bottom: 1px solid var(--color-rule);
    border-radius: 0;
    padding: var(--space-xs) 0;
    font-family: var(--font-serif-stack);
    font-style: italic;
    font-size: 1rem;
  }

  .search:focus {
    border-bottom-color: var(--color-accent);
  }

  .sort-btn {
    background: none;
    border: none;
    cursor: pointer;
    color: var(--color-ink-2);
    font-family: var(--font-sans-stack);
    font-size: var(--text-meta);
  }

  .filter-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs);
    align-items: baseline;
    margin-bottom: var(--space-sm);
  }

  .filter-label {
    color: var(--color-ink-3);
    margin-right: var(--space-xs);
  }

  .chip {
    background: transparent;
    border: 1px solid var(--color-rule-strong);
    border-radius: var(--radius-sm);
    padding: 0.15rem 0.55rem;
    font-family: var(--font-sans-stack);
    font-size: var(--text-meta);
    color: var(--color-ink-2);
    cursor: pointer;
  }

  .chip[aria-pressed="true"] {
    background: var(--color-accent-soft);
    border-color: var(--color-accent);
    color: var(--color-accent);
  }

  .count {
    font-family: var(--font-sans-stack);
    font-size: var(--text-meta);
    color: var(--color-ink-3);
    margin: var(--space-md) 0 var(--space-sm);
  }
</style>
