# Smart Sorting Studio — an independent concept by Danish Munawar

> **Independent, unofficial concept.** This project was built by Danish Munawar
> to explore an idea from Depict's public roadmap. It is **not** a Depict
> product, is **not affiliated with or endorsed by Depict**, and uses no Depict
> branding, logos, code, or data. Every product, price, and metric in the demo
> is invented mock data.

## The problem

Depict's public roadmap for Q4 2026–Q1 2027 lists, under "Coming in Q1 2027":

> **Smart sorting.** Today sorting rules stack in layers, all the new arrivals
> first, then all the bestsellers. Smart sorting gives every product one score
> across sales, newness and stock, so a product that is both new and selling
> gets credit for both. Depict picks the starting mix. You tune the weights,
> see why a product sits where it does, and test it against the sorting you
> have today.
>
> Source: https://www.depict.ai/updates/roadmap-q4-2026-q1-2027

With layered rules, a product that launched yesterday and is already selling
well still sits behind every other new arrival, and a proven bestseller waits
behind all of them. The merchandiser can't express "new *and* selling should
win" — the layers decide for them.

## What this demo builds

**Smart Sorting Studio** is a working interpretation of that roadmap item:

- **Mock fashion catalogue** — 12 invented products with sales (30d), newness
  (days since launch), stock, clicks and conversion. Product tiles are pure
  CSS gradients; there are no external images.
- **One transparent score per product** across sales, newness and stock
  health. Every card shows a stacked contribution bar and a per-signal
  breakdown in points, so you can see exactly why a product sits where it does.
- **Tunable weights** — three sliders (sales / newness / stock) that always
  normalise to 100%, with a "Balanced" starting mix, presets
  (Push new arrivals, Clear stock, Bestseller-led), and a reset.
- **Side-by-side comparison** — "Today: layered rules" (all new arrivals
  first, then all bestsellers) next to "Smart sorting", with per-product rank
  movement arrows, plus Smart-only / Today-only views.
- **Live insight strip** — how many products moved into the top 4 versus
  today, average stock health of the smart vs. layered top 4, and how many
  new-arrival / low-stock products sit in the smart top 4. All computed from
  the mock data at the current weights.

## How the scoring works

Each signal is scored 0–1 on a fixed, explainable scale:

| Signal       | Definition                                                        |
| ------------ | ----------------------------------------------------------------- |
| Sales        | Units sold in 30 days ÷ the catalogue's best seller               |
| Newness      | 1 on launch day, fading linearly to 0 at 90 days                  |
| Stock health | Units in stock ÷ 120, capped at 1 (so a top slot isn't wasted on a product about to sell out; weighting it up surfaces deep stock to clear) |

`score = (sales × w_sales + newness × w_newness + stock × w_stock) × 100`,
where the weights are the normalised slider values. Contributions shown on
each card are the individual terms of that sum, so they always add up to the
score. Ties break by units sold, then name, so ordering is deterministic.

"Today's layered rules" are modelled as: new arrivals (launched ≤ 14 days
ago) first, newest first; then everything else by units sold descending.

The scoring logic lives in [`src/lib/scoring.ts`](src/lib/scoring.ts) as pure
functions with no UI dependencies, and is covered by unit tests in
[`src/lib/scoring.test.ts`](src/lib/scoring.test.ts) — including the roadmap's
core example (a product that is both new and selling outranks a newer but
quiet one), weight normalisation, contribution sums, and preset behaviour.

## Tech

- **Vite + React + TypeScript** — matches the stack I work in day to day and
  builds to a plain static site.
- **No runtime dependencies beyond React**, no CSS framework, no external
  images or fonts. Accessible by default: labelled sliders, `aria-pressed`
  toggles, visible focus states, live-region insights, responsive layout, and
  `prefers-reduced-motion` support.
- **Vitest** for unit tests of the scoring/sorting logic.
- Deploys to **Vercel** as a static site with zero configuration (Vite is
  auto-detected; no `vercel.json` needed).

## Run it

```bash
npm install
npm run dev      # local dev server
npm test         # unit tests (Vitest)
npm run build    # type-check + production build to dist/
npm run preview  # preview the production build
```

## Project structure

```
index.html                  entry page
src/
  main.tsx                  React root
  App.tsx                   UI: controls, comparison, score cards
  styles.css                all styling (no framework)
  data/products.ts          invented mock catalogue
  lib/scoring.ts            pure scoring / sorting / insights logic
  lib/scoring.test.ts       unit tests
```

---

Built by **Danish Munawar** as an independent concept. Not affiliated with
Depict. Mock data only.
