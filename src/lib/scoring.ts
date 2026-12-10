/**
 * Smart Sorting scoring logic — pure, dependency-free, unit-tested.
 *
 * Concept (from Depict's public Q4 2026–Q1 2027 roadmap, "Smart sorting"):
 * instead of stacking sorting rules in layers (all new arrivals first, then
 * all bestsellers), every product gets ONE score across sales, newness and
 * stock, so a product that is both new and selling gets credit for both.
 * The merchandiser tunes the weights and can see why a product sits where
 * it does. This file is an independent interpretation of that idea, built
 * on mock data only.
 */

export interface Product {
  id: string;
  name: string;
  category: string;
  /** Price in EUR (mock). */
  price: number;
  /** Units sold in the last 30 days (mock). */
  sales30d: number;
  /** Days since the product launched (mock). */
  daysSinceLaunch: number;
  /** Units currently in stock (mock). */
  stock: number;
  /** Product-page clicks in the last 30 days (mock, display only). */
  clicks30d: number;
  /** Click-to-order conversion, percent (mock, display only). */
  conversionPct: number;
  /** CSS gradient stops for the product tile — no external images. */
  gradient: [string, string];
  /** Short monogram shown on the tile. */
  monogram: string;
}

export interface Weights {
  sales: number;
  newness: number;
  stock: number;
}

export type SignalKey = keyof Weights;

export const SIGNAL_KEYS: SignalKey[] = ['sales', 'newness', 'stock'];

/** A product launched within this many days counts as a "new arrival". */
export const NEW_ARRIVAL_DAYS = 14;

/** Newness fades linearly to zero over this many days. */
export const NEWNESS_WINDOW_DAYS = 90;

/** Stock at or above this level counts as fully healthy for scoring. */
export const HEALTHY_STOCK_LEVEL = 120;

/** Stock below this level is flagged as low in the UI. */
export const LOW_STOCK_LEVEL = 20;

export interface Preset {
  id: string;
  label: string;
  description: string;
  weights: Weights;
}

/** "Depict picks the starting mix" — Balanced is that starting point here. */
export const PRESETS: Preset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'The starting mix: sales-led, with real credit for newness.',
    weights: { sales: 50, newness: 30, stock: 20 },
  },
  {
    id: 'push-new',
    label: 'Push new arrivals',
    description: 'Give fresh products their moment, without ignoring sales.',
    weights: { sales: 25, newness: 60, stock: 15 },
  },
  {
    id: 'clear-stock',
    label: 'Clear stock',
    description: 'Surface well-stocked lines so inventory keeps moving.',
    weights: { sales: 20, newness: 10, stock: 70 },
  },
  {
    id: 'bestseller-led',
    label: 'Bestseller-led',
    description: 'Proven sellers first; newness is only a tie-breaker.',
    weights: { sales: 75, newness: 10, stock: 15 },
  },
];

export const DEFAULT_WEIGHTS: Weights = { ...PRESETS[0].weights };

/**
 * Normalise raw slider weights so they sum to 1.
 * Negative values are clamped to 0. If every weight is 0, fall back to an
 * equal mix so the ranking stays meaningful instead of collapsing.
 */
export function normalizeWeights(weights: Weights): Weights {
  const clamped: Weights = {
    sales: Math.max(0, weights.sales),
    newness: Math.max(0, weights.newness),
    stock: Math.max(0, weights.stock),
  };
  const total = clamped.sales + clamped.newness + clamped.stock;
  if (total === 0) {
    return { sales: 1 / 3, newness: 1 / 3, stock: 1 / 3 };
  }
  return {
    sales: clamped.sales / total,
    newness: clamped.newness / total,
    stock: clamped.stock / total,
  };
}

/**
 * Per-signal scores, each 0–1, defined on fixed, explainable scales:
 * - sales:   units sold relative to the catalogue's best seller.
 * - newness: 1 on launch day, fading linearly to 0 after 90 days.
 * - stock:   0 when sold out, rising to 1 at 120+ units (healthy cover,
 *            so a top slot is not wasted on a product about to sell out —
 *            and, weighted up, a way to clear deep stock).
 */
export function signalScores(
  product: Product,
  maxSales30d: number,
): Record<SignalKey, number> {
  return {
    sales: maxSales30d > 0 ? Math.min(1, product.sales30d / maxSales30d) : 0,
    newness: 1 - Math.min(product.daysSinceLaunch, NEWNESS_WINDOW_DAYS) / NEWNESS_WINDOW_DAYS,
    stock: Math.min(1, Math.max(0, product.stock) / HEALTHY_STOCK_LEVEL),
  };
}

export interface ScoredProduct {
  product: Product;
  /** One transparent score, 0–100. */
  score: number;
  /** Raw 0–1 signal scores before weighting. */
  signals: Record<SignalKey, number>;
  /** Points each signal contributed to the score; sums to `score`. */
  contributions: Record<SignalKey, number>;
  /** 1-based rank under smart sorting. */
  smartRank: number;
  /** 1-based rank under today's layered rules. */
  layeredRank: number;
  /** layeredRank − smartRank. Positive = moved up under smart sorting. */
  rankMovement: number;
}

/**
 * Today's layered rules: every new arrival first (newest first), then
 * everything else by bestseller order (most units sold first).
 * Ties break by name so the order is deterministic.
 */
export function sortLayered(products: Product[]): Product[] {
  const byName = (a: Product, b: Product) => a.name.localeCompare(b.name);
  const newArrivals = products
    .filter((p) => p.daysSinceLaunch <= NEW_ARRIVAL_DAYS)
    .sort((a, b) => a.daysSinceLaunch - b.daysSinceLaunch || byName(a, b));
  const rest = products
    .filter((p) => p.daysSinceLaunch > NEW_ARRIVAL_DAYS)
    .sort((a, b) => b.sales30d - a.sales30d || byName(a, b));
  return [...newArrivals, ...rest];
}

/**
 * Score and rank the whole catalogue under smart sorting, annotating each
 * product with its layered-rules rank and the movement between the two.
 */
export function scoreCatalogue(products: Product[], weights: Weights): ScoredProduct[] {
  const normalized = normalizeWeights(weights);
  const maxSales30d = products.reduce((max, p) => Math.max(max, p.sales30d), 0);
  const layeredRankById = new Map(
    sortLayered(products).map((p, index) => [p.id, index + 1]),
  );

  const scored = products.map((product) => {
    const signals = signalScores(product, maxSales30d);
    const contributions: Record<SignalKey, number> = {
      sales: signals.sales * normalized.sales * 100,
      newness: signals.newness * normalized.newness * 100,
      stock: signals.stock * normalized.stock * 100,
    };
    const score = contributions.sales + contributions.newness + contributions.stock;
    return { product, score, signals, contributions };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.product.sales30d - a.product.sales30d ||
      a.product.name.localeCompare(b.product.name),
  );

  return scored.map((entry, index) => {
    const smartRank = index + 1;
    const layeredRank = layeredRankById.get(entry.product.id) ?? smartRank;
    return {
      ...entry,
      smartRank,
      layeredRank,
      rankMovement: layeredRank - smartRank,
    };
  });
}

export interface Insights {
  /** Products in the smart top 4 that were not in the layered top 4. */
  movedIntoTop4: number;
  /** Names of those products, in smart-rank order. */
  movedIntoTop4Names: string[];
  /** Average stock of the smart top 4. */
  avgStockSmartTop4: number;
  /** Average stock of the layered top 4. */
  avgStockLayeredTop4: number;
  /** New arrivals (≤14 days) inside the smart top 4. */
  newArrivalsInSmartTop4: number;
  /** Low-stock products (<20 units) inside the smart top 4. */
  lowStockInSmartTop4: number;
}

const TOP_N = 4;

function averageStock(products: Product[]): number {
  if (products.length === 0) return 0;
  return products.reduce((sum, p) => sum + p.stock, 0) / products.length;
}

/** Summary numbers for the insight strip — computed from mock data only. */
export function computeInsights(scored: ScoredProduct[]): Insights {
  const smartTop = scored.slice(0, TOP_N);
  const layeredTop = [...scored]
    .sort((a, b) => a.layeredRank - b.layeredRank)
    .slice(0, TOP_N);
  const layeredTopIds = new Set(layeredTop.map((entry) => entry.product.id));
  const movedIn = smartTop.filter((entry) => !layeredTopIds.has(entry.product.id));

  return {
    movedIntoTop4: movedIn.length,
    movedIntoTop4Names: movedIn.map((entry) => entry.product.name),
    avgStockSmartTop4: averageStock(smartTop.map((entry) => entry.product)),
    avgStockLayeredTop4: averageStock(layeredTop.map((entry) => entry.product)),
    newArrivalsInSmartTop4: smartTop.filter(
      (entry) => entry.product.daysSinceLaunch <= NEW_ARRIVAL_DAYS,
    ).length,
    lowStockInSmartTop4: smartTop.filter(
      (entry) => entry.product.stock < LOW_STOCK_LEVEL,
    ).length,
  };
}
