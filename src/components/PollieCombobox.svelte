<script lang="ts">
  import { getPartyColour } from "../utils/pollie";
  import type { House } from "../types";

  export interface PollieOption {
    slug: string;
    name: string;
    party: string;
    house: House;
    division: string;
    state: string;
  }

  interface Props {
    id: string;
    label: string;
    placeholder: string;
    /** The politicians to search. Leave it out and give `src` to fetch them on first focus. */
    options?: PollieOption[];
    src?: string;
    large?: boolean;
    value?: string;
    oninput?: () => void;
  }

  let {
    id,
    label,
    placeholder,
    options,
    src,
    large = false,
    value = $bindable(""),
    oninput,
  }: Props = $props();

  const MAX_RESULTS = 20;

  let fetched = $state.raw<PollieOption[]>();
  let loadState = $state<"idle" | "loading" | "failed">("idle");
  let open = $state(false);
  let active = $state(-1);

  const query = $derived(value.toLowerCase().trim());

  const haystack = $derived(
    (options ?? fetched ?? []).map((pollie) => ({
      pollie,
      text: `${pollie.name} ${pollie.division} ${pollie.state} ${pollie.party}`.toLowerCase(),
    })),
  );

  const results = $derived(
    query
      ? haystack
          .filter(({ text }) => text.includes(query))
          .slice(0, MAX_RESULTS)
          .map(({ pollie }) => pollie)
      : [],
  );

  const showList = $derived(open && results.length > 0);

  const message = $derived.by(() => {
    if (!open || !query) return "";
    if (loadState === "loading") return "Loading…";
    if (loadState === "failed")
      return "Couldn't load the list of politicians. Reload to try again.";
    if (results.length === 0) return "No politicians found";
    return `${results.length} ${results.length === 1 ? "result" : "results"}`;
  });

  async function load() {
    if (!src || fetched || loadState === "loading") return;
    loadState = "loading";
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`${src} returned ${response.status}`);
      fetched = await response.json();
      loadState = "idle";
    } catch (error) {
      console.error(error);
      loadState = "failed";
    }
  }

  function visit(pollie: PollieOption) {
    location.assign(`/pollies/${pollie.slug}/`);
  }

  function handleInput() {
    open = query.length > 0;
    active = -1;
    oninput?.();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!query) return;
      event.preventDefault();
      open = true;
      const step = event.key === "ArrowDown" ? 1 : -1;
      active = Math.max(0, Math.min(results.length - 1, active + step));
    } else if (event.key === "Enter" && showList && results[active]) {
      event.preventDefault();
      visit(results[active]);
    } else if (event.key === "Escape" && open) {
      open = false;
      active = -1;
    }
  }

  $effect(() => {
    if (showList && active >= 0) {
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
    }
  });
</script>

<div class="combobox" class:large>
  <label for={id} class="visually-hidden">{label}</label>
  <input
    {id}
    type="text"
    role="combobox"
    bind:value
    oninput={handleInput}
    onkeydown={handleKeydown}
    onfocus={() => {
      load();
      open = query.length > 0;
    }}
    onblur={() => (open = false)}
    {placeholder}
    autocomplete="off"
    autocorrect="off"
    spellcheck="false"
    aria-autocomplete="list"
    aria-expanded={showList}
    aria-controls={`${id}-listbox`}
    aria-activedescendant={showList && active >= 0 ? `${id}-option-${active}` : undefined}
  />
  {#if open && query}
    <!-- Cancelling mousedown keeps focus in the input, so a click on an option
         lands before the list closes. -->
    <div class="popup" role="presentation" onmousedown={(event) => event.preventDefault()}>
      {#if results.length > 0}
        <ul id={`${id}-listbox`} role="listbox" aria-label={label}>
          {#each results as pollie, i (pollie.slug)}
            <!-- Focus stays in the input, whose keydown handler selects options. -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <li
              id={`${id}-option-${i}`}
              role="option"
              class="option"
              class:active={i === active}
              aria-selected={i === active}
              onclick={() => visit(pollie)}
              onmouseenter={() => (active = i)}
            >
              <span class="name">{pollie.name}</span>
              <span class="meta">
                <span class={`marker marker-${getPartyColour(pollie.party) ?? "default"}`}>
                  {pollie.party}
                </span>
                <span class={`marker marker-${pollie.house}`}>
                  {pollie.house === "senate" ? "Senator" : "MP"}
                </span>
                <span class="location">
                  {[pollie.division, pollie.state].filter(Boolean).join(", ")}
                </span>
              </span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="note" aria-hidden="true">{message}</p>
      {/if}
    </div>
  {/if}
  <p class="visually-hidden" role="status">{message}</p>
</div>

<style>
  .combobox {
    position: relative;
  }

  input {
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

  .large input {
    font-size: 1.2rem;
    padding: var(--space-sm) 0;
    border-bottom-color: var(--color-rule-strong);
  }

  input:focus {
    border-bottom-color: var(--color-accent);
    box-shadow: 0 1px 0 0 var(--color-accent);
  }

  .popup {
    position: absolute;
    inset: 100% 0 auto;
    background: var(--color-paper);
    border: 1px solid var(--color-rule-strong);
    border-top: none;
    max-height: 22rem;
    overflow-y: auto;
    z-index: 100;
  }

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .option {
    padding: var(--space-sm) var(--space-md);
    cursor: pointer;
    display: grid;
    gap: 0.2rem;
  }

  .option:not(:last-child) {
    border-bottom: 1px solid var(--color-rule);
  }

  .option.active {
    background: var(--color-paper-tint);
  }

  .name {
    font-family: var(--font-serif-stack);
    font-weight: 600;
    color: var(--color-ink);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs);
    font-family: var(--font-sans-stack);
    font-size: var(--text-meta);
  }

  .location {
    color: var(--color-ink-3);
  }

  .note {
    margin: 0;
    padding: var(--space-md);
    font-style: italic;
    color: var(--color-ink-3);
  }
</style>
