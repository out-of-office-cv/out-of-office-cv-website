import { defineConfig, fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import { unified } from "@astrojs/markdown-remark";
import remarkSmartypants from "remark-smartypants";
import plausible from "./src/plausible";

export default defineConfig({
  site: "https://www.outofoffice.cv",
  // GitHub Pages serves each page at its directory URL and redirects the
  // slashless form, so links carry the slash.
  trailingSlash: "always",
  compressHTML: true,
  integrations: [svelte(), sitemap(), plausible("outofoffice.cv")],
  markdown: {
    processor: unified({
      remarkPlugins: [[remarkSmartypants as never, { dashes: "oldschool" }]],
    }),
  },
  fonts: [
    {
      name: "Source Serif 4",
      cssVariable: "--font-serif",
      provider: fontProviders.google(),
      weights: ["300 900"],
      styles: ["normal", "italic"],
      subsets: ["latin"],
    },
    {
      name: "Public Sans",
      cssVariable: "--font-sans",
      provider: fontProviders.google(),
      weights: ["300 700"],
      styles: ["normal"],
      subsets: ["latin"],
    },
  ],
});
