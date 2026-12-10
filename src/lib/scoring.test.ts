import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEIGHTS,
  PRESETS,
  computeInsights,
  normalizeWeights,
  scoreCatalogue,
  signalScores,
  sortLayered,
  type Product,
} from './scoring';
import { PRODUCTS } from '../data/products';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'test-product',
    name: 'Test Product',
    category: 'Test',
    price: 100,
    sales30d: 100,
    daysSinceLaunch: 30,
    stock: 60,
    clicks30d: 1000,
    conversionPct: 2,
    gradient: ['#000000', '#ffffff'],
    monogram: 'Te',
    ...overrides,
  };
}

describe('normalizeWeights', () => {
  it('normalises weights to sum to 1', () => {
    const normalized = normalizeWeights({ sales: 50, newness: 30, stock: 20 });
    expect(normalized.sales).toBeCloseTo(0.5);
    expect(normalized.newness).toBeCloseTo(0.3);
    expect(normalized.stock).toBeCloseTo(0.2);
    expect(normalized.sales + normalized.newness + normalized.stock).toBeCloseTo(1);
  });

  it('is scale-invariant: doubling every slider changes nothing', () => {
    expect(normalizeWeights({ sales: 100, newness: 60, stock: 40 })).toEqual(
      normalizeWeights({ sales: 50, newness: 30, stock: 20 }),
    );
  });

  it('falls back to an equal mix when every weight is zero', () => {
    const normalized = normalizeWeights({ sales: 0, newness: 0, stock: 0 });
    expect(normalized.sales).toBeCloseTo(1 / 3);
    expect(normalized.newness).toBeCloseTo(1 / 3);
    expect(normalized.stock).toBeCloseTo(1 / 3);
  });

  it('clamps negative weights to zero', () => {
    const normalized = normalizeWeights({ sales: -50, newness: 50, stock: 50 });
    expect(normalized.sales).toBe(0);
    expect(normalized.newness).toBeCloseTo(0.5);
  });
});

describe('signalScores', () => {
  it('scores sales relative to the catalogue best seller', () => {
    expect(signalScores(makeProduct({ sales30d: 200 }), 200).sales).toBe(1);
    expect(signalScores(makeProduct({ sales30d: 50 }), 200).sales).toBe(0.25);
    expect(signalScores(makeProduct({ sales30d: 50 }), 0).sales).toBe(0);
  });

  it('fades newness linearly to zero over 90 days', () => {
    expect(signalScores(makeProduct({ daysSinceLaunch: 0 }), 100).newness).toBe(1);
    expect(signalScores(makeProduct({ daysSinceLaunch: 45 }), 100).newness).toBeCloseTo(0.5);
    expect(signalScores(makeProduct({ daysSinceLaunch: 90 }), 100).newness).toBe(0);
    expect(signalScores(makeProduct({ daysSinceLaunch: 200 }), 100).newness).toBe(0);
  });

  it('caps stock health at 120 units and floors it at zero', () => {
    expect(signalScores(makeProduct({ stock: 0 }), 100).stock).toBe(0);
    expect(signalScores(makeProduct({ stock: 60 }), 100).stock).toBe(0.5);
    expect(signalScores(makeProduct({ stock: 240 }), 100).stock).toBe(1);
  });
});

describe('sortLayered (today: layered rules)', () => {
  it('puts every new arrival first, then bestsellers', () => {
    const ordered = sortLayered(PRODUCTS).map((p) => p.id);
    // New arrivals (≤14 days), newest first.
    expect(ordered.slice(0, 5)).toEqual([
      'drift-pleated-shorts',
      'atlas-wide-trousers',
      'lumen-slip-dress',
      'mira-satin-skirt',
      'ember-graphic-tee',
    ]);
    // Then the rest by units sold, even the catalogue's best seller.
    expect(ordered[5]).toBe('halo-ribbed-tank');
    expect(ordered).toHaveLength(PRODUCTS.length);
  });

  it('does not mutate the input array', () => {
    const input = [...PRODUCTS];
    sortLayered(input);
    expect(input.map((p) => p.id)).toEqual(PRODUCTS.map((p) => p.id));
  });
});

describe('scoreCatalogue (smart sorting)', () => {
  it('gives a product that is both new and selling credit for both', () => {
    // The roadmap's core example: under layered rules the brand-new but
    // barely-selling product wins the top slot; under smart sorting the
    // slightly older product that is also selling well outranks it.
    const newAndSelling = makeProduct({
      id: 'new-and-selling',
      name: 'New And Selling',
      sales30d: 180,
      daysSinceLaunch: 6,
      stock: 80,
    });
    const newButQuiet = makeProduct({
      id: 'new-but-quiet',
      name: 'New But Quiet',
      sales30d: 20,
      daysSinceLaunch: 2,
      stock: 80,
    });
    const oldBestseller = makeProduct({
      id: 'old-bestseller',
      name: 'Old Bestseller',
      sales30d: 200,
      daysSinceLaunch: 120,
      stock: 80,
    });

    const scored = scoreCatalogue([newButQuiet, oldBestseller, newAndSelling], DEFAULT_WEIGHTS);
    expect(scored[0].product.id).toBe('new-and-selling');
    // Layered rules would have buried it behind the newer product.
    expect(scored[0].layeredRank).toBe(2);
    expect(scored[0].rankMovement).toBe(1);
  });

  it('contributions sum to the score and stay within 0–100', () => {
    for (const entry of scoreCatalogue(PRODUCTS, DEFAULT_WEIGHTS)) {
      const sum =
        entry.contributions.sales + entry.contributions.newness + entry.contributions.stock;
      expect(sum).toBeCloseTo(entry.score, 10);
      expect(entry.score).toBeGreaterThanOrEqual(0);
      expect(entry.score).toBeLessThanOrEqual(100);
    }
  });

  it('ranks are a complete 1..n permutation in both orderings', () => {
    const scored = scoreCatalogue(PRODUCTS, DEFAULT_WEIGHTS);
    expect(scored.map((e) => e.smartRank)).toEqual(
      Array.from({ length: PRODUCTS.length }, (_, i) => i + 1),
    );
    expect([...scored.map((e) => e.layeredRank)].sort((a, b) => a - b)).toEqual(
      Array.from({ length: PRODUCTS.length }, (_, i) => i + 1),
    );
    for (const entry of scored) {
      expect(entry.rankMovement).toBe(entry.layeredRank - entry.smartRank);
    }
  });

  it('is sorted by descending score', () => {
    const scored = scoreCatalogue(PRODUCTS, DEFAULT_WEIGHTS);
    for (let i = 1; i < scored.length; i += 1) {
      expect(scored[i - 1].score).toBeGreaterThanOrEqual(scored[i].score);
    }
  });

  it('tuning weights actually re-ranks: clear-stock lifts deep stock', () => {
    const clearStock = PRESETS.find((p) => p.id === 'clear-stock');
    if (!clearStock) throw new Error('clear-stock preset missing');
    const balanced = scoreCatalogue(PRODUCTS, DEFAULT_WEIGHTS);
    const clearing = scoreCatalogue(PRODUCTS, clearStock.weights);
    const rankIn = (list: typeof balanced, id: string) =>
      list.find((e) => e.product.id === id)?.smartRank ?? -1;
    // Ember Graphic Tee holds the deepest stock (140 units).
    expect(rankIn(clearing, 'ember-graphic-tee')).toBeLessThan(
      rankIn(balanced, 'ember-graphic-tee'),
    );
    // Halo Ribbed Tank is nearly sold out (9 units), so it falls.
    expect(rankIn(clearing, 'halo-ribbed-tank')).toBeGreaterThan(
      rankIn(balanced, 'halo-ribbed-tank'),
    );
  });

  it('a single-signal weighting ranks purely by that signal', () => {
    const salesOnly = scoreCatalogue(PRODUCTS, { sales: 100, newness: 0, stock: 0 });
    expect(salesOnly[0].product.id).toBe('halo-ribbed-tank'); // 264 units, the max
    expect(salesOnly[0].score).toBeCloseTo(100);
    expect(salesOnly[0].contributions.newness).toBe(0);
  });
});

describe('computeInsights', () => {
  it('reports top-4 movement and stock health from the mock catalogue', () => {
    const insights = computeInsights(scoreCatalogue(PRODUCTS, DEFAULT_WEIGHTS));
    expect(insights.movedIntoTop4).toBe(insights.movedIntoTop4Names.length);
    expect(insights.movedIntoTop4).toBeGreaterThan(0);
    expect(insights.movedIntoTop4).toBeLessThanOrEqual(4);
    expect(insights.avgStockSmartTop4).toBeGreaterThan(0);
    expect(insights.avgStockLayeredTop4).toBeGreaterThan(0);
    expect(insights.newArrivalsInSmartTop4).toBeGreaterThanOrEqual(0);
    expect(insights.lowStockInSmartTop4).toBeGreaterThanOrEqual(0);
  });

  it('handles an empty catalogue without dividing by zero', () => {
    const insights = computeInsights([]);
    expect(insights.movedIntoTop4).toBe(0);
    expect(insights.avgStockSmartTop4).toBe(0);
  });
});

describe('presets', () => {
  it('every preset has positive weights that normalise cleanly', () => {
    for (const preset of PRESETS) {
      const normalized = normalizeWeights(preset.weights);
      expect(normalized.sales + normalized.newness + normalized.stock).toBeCloseTo(1);
    }
    expect(DEFAULT_WEIGHTS).toEqual(PRESETS[0].weights);
  });
});
