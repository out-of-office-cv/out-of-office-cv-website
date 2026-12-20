<script lang="ts">
  import { getPartyColour } from "../utils/pollie";
  import type { House } from "../types";

  interface PollieOption {
    slug: string;
    name: string;
    party: string;
    house: House;
    division: string;
    state: string;
  }

  // An island with no props types as `Record<string, never>`, which rejects
  // Astro's `client:*` directive under the TypeScript 7 content mappers.
  const _props: Record<string, unknown> = $props();

  let inputValue = $state("");
  let open = $state(false);
  let highlightedIndex = $state(-1);
  let pollies = $state<PollieOption[]>([]);
  let loaded = $state(false);
  let loading = $state(false);

  async function loadPollies() {
    if (loaded || loading) return;
    loading = true;
    try {
      const res = await fetch("/pollies-index.json");
      if (res.ok) {
        pollies = await res.json();
        loaded = true;
      }
    } finally {
      loading = false;
    }
  }

  let filtered = $derived.by(() => {
    const query = inputValue.toLowerCase().trim();
    if (!query) return [];
    return pollies
      .filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.slug.includes(query) ||
          p.division.toLowerCase().includes(query) ||
          p.state.toLowerCase().includes(query) ||
          p.party.toLowerCase().includes(query),
      )
      .slice(0, 20);
  });

  function handleKeydown(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      highlightedIndex = Math.min(highlightedIndex + 1, filtered.length - 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      highlightedIndex = Math.max(highlightedIndex - 1, 0);
    } else if (e.key === "Enter" && highlightedIndex >= 0) {
      e.preventDefault();
      window.location.href = `/pollies/${filtered[highlightedIndex].slug}/`;
    } else if (e.key === "Escape") {
      open = false;
    }
  }

  function handleInput() {
    open = inputValue.trim().length > 0;
    highlightedIndex = -1;
  }

  function markerClass(party: string): string {
    const colour = getPartyColour(party);
    return `marker marker-${colour || "default"}`;
  }

  function houseClass(house: House): string {
    return `marker marker-${house}`;
  }
</script>

<div class="pollie-search-wrapper">
  <label for="pollie-detail-search" class="visually-hidden"> Jump to another politician </label>
  <div class="search-wrapper">
    <!-- svelte-ignore a11y_role_supports_aria_props -->
    <input
      id="pollie-detail-search"
      type="text"
      bind:value={inputValue}
      oninput={handleInput}
      onkeydown={handleKeydown}
      onfocusin={() => {
        loadPollies();
        if (inputValue.trim()) open = true;
      }}
      onfocusout={() => {
        setTimeout(() => (open = false), 150);
      }}
      placeholder="Jump to another politician…"
      class="search-input"
      role="combobox"
      aria-expanded={open}
      aria-controls="pollie-search-listbox"
      aria-autocomplete="list"
      aria-activedescendant={highlightedIndex >= 0
        ? `pollie-search-option-${highlightedIndex}`
        : undefined}
    />
    {#if open && inputValue.trim()}
      <ul id="pollie-search-listbox" class="combobox-content" role="listbox">
        {#if !loaded && loading}
          <li class="combobox-empty">Loading…</li>
        {:else}
          {#each filtered as pollie, i (pollie.slug)}
            <li
              id={`pollie-search-option-${i}`}
              role="option"
              class="combobox-item"
              class:highlighted={i === highlightedIndex}
              aria-selected={i === highlightedIndex}
              onmousedown={() => {
                window.location.href = `/pollies/${pollie.slug}/`;
              }}
              onmouseenter={() => {
                highlightedIndex = i;
              }}
            >
              <span class="combobox-name">{pollie.name}</span>
              <span class="combobox-meta">
                <span class={markerClass(pollie.party)}>{pollie.party}</span>
                <span class={houseClass(pollie.house)}>
                  {pollie.house === "senate" ? "Senator" : "MP"}
                </span>
                <span class="combobox-location">
                  {pollie.division || pollie.state}{pollie.division ? `, ${pollie.state}` : ""}
                </span>
              </span>
            </li>
          {:else}
            <li class="combobox-empty">No politicians found</li>
          {/each}
        {/if}
      </ul>
    {/if}
  </div>
</div>

<style>
  .pollie-search-wrapper {
    margin-bottom: var(--space-xl);
    max-width: 34rem;
  }

  .search-wrapper {
    position: relative;
  }

  .search-input {
    width: 100%;
    font-family: var(--font-serif-stack);
    font-size: 1rem;
    font-style: italic;
    padding: var(--space-xs) 0;
    background: transparent;
    color: var(--color-ink);
    border: none;
    border-bottom: 1px solid var(--color-rule);
    border-radius: 0;
    transition: border-bottom-color var(--dur-fast) var(--ease-out);
  }

  .search-input::placeholder {
    color: var(--color-ink-3);
    font-style: italic;
  }

  .search-input:focus {
    border-bottom-color: var(--color-accent);
    box-shadow: 0 1px 0 0 var(--color-accent);
  }

  .combobox-content {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    list-style: none;
    padding: 0;
    margin: 0;
    background: var(--color-paper);
    border: 1px solid var(--color-rule-strong);
    border-top: none;
    max-height: 20rem;
    overflow-y: auto;
    z-index: 100;
  }

  .combobox-item {
    padding: var(--space-sm) var(--space-md);
    cursor: pointer;
    border-bottom: 1px solid var(--color-rule);
    display: grid;
    gap: 0.2rem;
  }

  .combobox-item:last-child {
    border-bottom: none;
  }

  .combobox-item.highlighted {
    background: var(--color-paper-tint);
  }

  .combobox-name {
    font-family: var(--font-serif-stack);
    font-weight: 600;
    color: var(--color-ink);
  }

  .combobox-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs);
    font-family: var(--font-sans-stack);
    font-size: var(--text-meta);
  }

  .combobox-location {
    color: var(--color-ink-3);
  }

  .combobox-empty {
    padding: var(--space-md);
    font-style: italic;
    color: var(--color-ink-3);
  }
</style>
