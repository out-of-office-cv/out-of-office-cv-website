<script lang="ts">
  import vegaEmbed from "vega-embed";
  import type { TopLevelSpec } from "vega-lite";
  import type { CategoryTotal } from "../utils/analytics";
  import { categoryColourArray } from "../utils/categoryColours";
  import { getVegaConfig } from "../utils/vegaTheme";
  import {
    isNarrowViewport,
    watchNarrowViewport,
    wrapCategoryLabelExpr,
  } from "../utils/chartLayout";

  interface Props {
    data: CategoryTotal[];
  }

  let { data }: Props = $props();
  let chartDiv: HTMLDivElement | undefined;
  let narrow = $state(isNarrowViewport());

  function buildSpec(): TopLevelSpec {
    const categoryOrder = data.map((d) => d.category);
    const colourRange = categoryOrder.map((_, i) => categoryColourArray[i]);
    return {
      $schema: "https://vega.github.io/schema/vega-lite/v6.json",
      data: { values: data },
      mark: { type: "bar", tooltip: true },
      encoding: {
        y: {
          field: "category",
          type: "nominal",
          sort: null,
          axis: {
            title: null,
            labelLimit: narrow ? 240 : 280,
            ...(narrow && { labelExpr: wrapCategoryLabelExpr }),
          },
        },
        x: {
          field: "count",
          type: "quantitative",
          axis: { title: "Gigs", tickMinStep: 1 },
        },
        color: {
          field: "category",
          type: "nominal",
          scale: { domain: categoryOrder, range: colourRange },
          legend: null,
        },
        tooltip: [
          { field: "category", type: "nominal", title: "Category" },
          { field: "count", type: "quantitative", title: "Gigs" },
        ],
      },
      width: "container",
      height: { step: narrow ? 32 : 22 },
      config: getVegaConfig(),
    };
  }

  $effect(() => watchNarrowViewport((n) => (narrow = n)));

  $effect(() => {
    if (!chartDiv) return;
    let cancelled = false;
    let result: { finalize?: () => void } | null = null;

    vegaEmbed(chartDiv, buildSpec(), { actions: false, renderer: "svg" })
      .then((r) => {
        if (cancelled) {
          r.finalize?.();
          return;
        }
        result = r;
      })
      .catch((err) => {
        console.error("Failed to render distribution chart", err);
      });

    return () => {
      cancelled = true;
      result?.finalize?.();
    };
  });
</script>

<div class="chart-scroll">
  <div class="chart-min">
    <div class="chart" bind:this={chartDiv} style:--rows={data.length} aria-hidden="true"></div>
  </div>
</div>

<style>
  .chart-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }

  .chart-min {
    min-width: 22rem;
  }

  /* The height Vega will draw at (one band per category, plus axes), reserved
     so the page does not jump when the chart arrives. The band heights match
     the spec's `height.step`. */
  .chart {
    width: 100%;
    min-height: calc(var(--rows) * 22px + 3rem);
  }

  @media (width <= 36rem) {
    .chart {
      min-height: calc(var(--rows) * 32px + 3rem);
    }
  }
</style>
