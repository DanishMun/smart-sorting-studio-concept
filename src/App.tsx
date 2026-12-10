import { useMemo, useState } from 'react';
import { PRODUCTS } from './data/products';
import {
  DEFAULT_WEIGHTS,
  LOW_STOCK_LEVEL,
  NEW_ARRIVAL_DAYS,
  PRESETS,
  computeInsights,
  normalizeWeights,
  scoreCatalogue,
  type Product,
  type ScoredProduct,
  type SignalKey,
  type Weights,
} from './lib/scoring';

type ViewMode = 'compare' | 'smart' | 'today';

const ROADMAP_URL = 'https://www.depict.ai/updates/roadmap-q4-2026-q1-2027';

const SIGNALS: Array<{
  key: SignalKey;
  label: string;
  hint: string;
  detail: (entry: ScoredProduct) => string;
}> = [
  {
    key: 'sales',
    label: 'Sales',
    hint: 'Units sold in the last 30 days, relative to the best seller.',
    detail: (entry) =>
      `${entry.product.sales30d} sold · ${Math.round(entry.signals.sales * 100)}% of best seller`,
  },
  {
    key: 'newness',
    label: 'Newness',
    hint: 'Full credit on launch day, fading to zero over 90 days.',
    detail: (entry) =>
      `launched ${entry.product.daysSinceLaunch}d ago · ${Math.round(entry.signals.newness * 100)}% fresh`,
  },
  {
    key: 'stock',
    label: 'Stock health',
    hint: 'Rises with units in stock, full credit at 120+. Weight it up to clear deep stock.',
    detail: (entry) =>
      `${entry.product.stock} in stock · ${Math.round(entry.signals.stock * 100)}% healthy`,
  },
];

function formatClicks(clicks: number): string {
  return clicks >= 1000 ? `${(clicks / 1000).toFixed(1)}k` : `${clicks}`;
}

function ProductTile({ product, size }: { product: Product; size: 'large' | 'small' }) {
  return (
    <div
      className={`tile tile--${size}`}
      style={{
        backgroundImage: `repeating-linear-gradient(115deg, rgba(255,255,255,0.14) 0 2px, transparent 2px 14px), linear-gradient(140deg, ${product.gradient[0]}, ${product.gradient[1]})`,
      }}
      aria-hidden="true"
    >
      <span className="tile__monogram">{product.monogram}</span>
    </div>
  );
}

function MovementBadge({ entry }: { entry: ScoredProduct }) {
  const movement = entry.rankMovement;
  if (movement === 0) {
    return (
      <span className="movement movement--same" aria-label="Same rank as layered rules">
        — same as today
      </span>
    );
  }
  const up = movement > 0;
  return (
    <span
      className={`movement ${up ? 'movement--up' : 'movement--down'}`}
      aria-label={`${up ? 'Up' : 'Down'} ${Math.abs(movement)} places versus layered rules, where it ranked number ${entry.layeredRank}`}
    >
      <span aria-hidden="true">{up ? '↑' : '↓'} {Math.abs(movement)}</span>
      <span className="movement__from">from #{entry.layeredRank} today</span>
    </span>
  );
}

function SmartCard({ entry }: { entry: ScoredProduct }) {
  const { product } = entry;
  const isNew = product.daysSinceLaunch <= NEW_ARRIVAL_DAYS;
  const isLowStock = product.stock < LOW_STOCK_LEVEL;

  return (
    <li className="card">
      <div className="card__rank" aria-label={`Smart rank ${entry.smartRank}`}>
        {entry.smartRank}
      </div>
      <ProductTile product={product} size="large" />
      <div className="card__body">
        <div className="card__heading">
          <div>
            <h3 className="card__name">{product.name}</h3>
            <p className="card__meta">
              {product.category} · €{product.price}
              {isNew && <span className="tag tag--new">New arrival</span>}
              {isLowStock && <span className="tag tag--low">Low stock</span>}
            </p>
          </div>
          <div className="card__score">
            <span className="card__score-value">{entry.score.toFixed(1)}</span>
            <span className="card__score-label">score / 100</span>
          </div>
        </div>

        <MovementBadge entry={entry} />

        <p className="card__metrics">
          {product.sales30d} sold in 30d · launched {product.daysSinceLaunch}d ago ·{' '}
          {product.stock} in stock · {formatClicks(product.clicks30d)} clicks ·{' '}
          {product.conversionPct.toFixed(1)}% conversion
        </p>

        <div
          className="contrib-bar"
          role="img"
          aria-label={`Score breakdown: ${SIGNALS.map(
            (signal) => `${signal.label} contributes ${entry.contributions[signal.key].toFixed(1)} points`,
          ).join(', ')}`}
        >
          {SIGNALS.map((signal) => (
            <span
              key={signal.key}
              className={`contrib-bar__segment contrib-bar__segment--${signal.key}`}
              style={{ width: `${entry.contributions[signal.key]}%` }}
            />
          ))}
        </div>
        <ul className="contrib-legend">
          {SIGNALS.map((signal) => (
            <li key={signal.key} className="contrib-legend__item">
              <span className={`dot dot--${signal.key}`} aria-hidden="true" />
              <span className="contrib-legend__label">{signal.label}</span>
              <span className="contrib-legend__detail">{signal.detail(entry)}</span>
              <span className="contrib-legend__points">
                +{entry.contributions[signal.key].toFixed(1)} pts
              </span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function LayeredRow({ entry }: { entry: ScoredProduct }) {
  const { product } = entry;
  const isNew = product.daysSinceLaunch <= NEW_ARRIVAL_DAYS;
  return (
    <li className="layered-row">
      <span className="layered-row__rank">{entry.layeredRank}</span>
      <ProductTile product={product} size="small" />
      <div className="layered-row__body">
        <p className="layered-row__name">{product.name}</p>
        <p className="layered-row__meta">
          {isNew
            ? `New arrival · launched ${product.daysSinceLaunch}d ago`
            : `Bestseller order · ${product.sales30d} sold in 30d`}
        </p>
      </div>
      <span className="layered-row__smart">→ #{entry.smartRank} smart</span>
    </li>
  );
}

export default function App() {
  const [weights, setWeights] = useState<Weights>(DEFAULT_WEIGHTS);
  const [viewMode, setViewMode] = useState<ViewMode>('compare');

  const normalized = useMemo(() => normalizeWeights(weights), [weights]);
  const scored = useMemo(() => scoreCatalogue(PRODUCTS, weights), [weights]);
  const layeredOrder = useMemo(
    () => [...scored].sort((a, b) => a.layeredRank - b.layeredRank),
    [scored],
  );
  const insights = useMemo(() => computeInsights(scored), [scored]);

  const activePreset = PRESETS.find(
    (preset) =>
      preset.weights.sales === weights.sales &&
      preset.weights.newness === weights.newness &&
      preset.weights.stock === weights.stock,
  );
  const allZero = weights.sales === 0 && weights.newness === 0 && weights.stock === 0;

  const setWeight = (key: SignalKey, value: number) =>
    setWeights((current) => ({ ...current, [key]: value }));

  const insightSentence =
    insights.movedIntoTop4 === 0
      ? 'The smart top 4 matches today’s layered top 4 at these weights.'
      : `${insights.movedIntoTop4} product${insights.movedIntoTop4 === 1 ? '' : 's'} moved into the top 4 versus today (${insights.movedIntoTop4Names.join(', ')}).`;

  return (
    <div className="page">
      <header className="hero">
        <p className="hero__eyebrow">
          <span className="badge">Independent concept</span>
          <span>Unofficial demo by Danish Munawar — not affiliated with Depict. Mock data only.</span>
        </p>
        <h1>Smart Sorting Studio</h1>
        <p className="hero__lede">
          Today, sorting rules stack in layers: all the new arrivals first, then all the
          bestsellers — so a product that is both new <em>and</em> selling still waits its turn.
          Smart sorting gives every product one score across sales, newness and stock. Tune the
          weights, see why each product sits where it does, and test it against the sorting you
          have today.
        </p>
        <p className="hero__source">
          Inspired by the “Smart sorting” item in Depict’s public roadmap (Coming in Q1 2027):{' '}
          <a href={ROADMAP_URL} target="_blank" rel="noreferrer">
            depict.ai/updates/roadmap-q4-2026-q1-2027
          </a>
          . This is my own interpretation of that idea, built from scratch — no Depict code,
          branding or data.
        </p>
      </header>

      <main className="layout">
        <section className="panel controls" aria-labelledby="controls-heading">
          <h2 id="controls-heading">Tune the mix</h2>
          <p className="controls__intro">
            The starting mix is <strong>Balanced</strong>. Move a slider and the whole catalogue
            re-ranks — weights always normalise to 100%.
          </p>

          <div className="presets" role="group" aria-label="Weight presets">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset"
                aria-pressed={activePreset?.id === preset.id}
                onClick={() => setWeights({ ...preset.weights })}
              >
                <span className="preset__label">{preset.label}</span>
                <span className="preset__weights">
                  {preset.weights.sales} / {preset.weights.newness} / {preset.weights.stock}
                </span>
              </button>
            ))}
          </div>
          <p className="controls__preset-note" aria-live="polite">
            {activePreset
              ? `${activePreset.label}: ${activePreset.description}`
              : 'Custom mix — your own weights.'}
          </p>

          {SIGNALS.map((signal) => {
            const sliderId = `weight-${signal.key}`;
            const hintId = `${sliderId}-hint`;
            return (
              <div key={signal.key} className="slider-row">
                <div className="slider-row__header">
                  <label htmlFor={sliderId}>
                    <span className={`dot dot--${signal.key}`} aria-hidden="true" /> {signal.label}
                  </label>
                  <output htmlFor={sliderId} aria-label={`${signal.label} normalised weight`}>
                    {Math.round(normalized[signal.key] * 100)}%
                  </output>
                </div>
                <input
                  id={sliderId}
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={weights[signal.key]}
                  aria-describedby={hintId}
                  onChange={(event) => setWeight(signal.key, Number(event.target.value))}
                />
                <p id={hintId} className="slider-row__hint">
                  {signal.hint}
                </p>
              </div>
            );
          })}

          {allZero && (
            <p className="controls__warning" role="status">
              All weights are zero, so an equal mix is being applied. Raise any slider to take
              control again.
            </p>
          )}

          <button
            type="button"
            className="reset-button"
            onClick={() => setWeights({ ...DEFAULT_WEIGHTS })}
          >
            Reset to Balanced
          </button>

          <details className="how-it-works">
            <summary>How the score works</summary>
            <ul>
              <li>
                <strong>Sales (0–1):</strong> units sold in 30 days ÷ the catalogue’s best seller.
              </li>
              <li>
                <strong>Newness (0–1):</strong> 1 on launch day, fading linearly to 0 at 90 days.
              </li>
              <li>
                <strong>Stock health (0–1):</strong> units in stock ÷ 120, capped at 1 — so a top
                slot isn’t wasted on a product about to sell out.
              </li>
              <li>
                <strong>Score:</strong> the weighted sum × 100. Each card shows exactly how many
                points each signal contributed.
              </li>
              <li>
                <strong>Today’s layered rules:</strong> new arrivals (launched ≤{NEW_ARRIVAL_DAYS}{' '}
                days ago) first, newest first; then everything else by units sold.
              </li>
            </ul>
          </details>
        </section>

        <div className="results">
          <section className="panel insights" aria-labelledby="insights-heading">
            <h2 id="insights-heading" className="visually-hidden">
              What changed
            </h2>
            <p className="insights__sentence" aria-live="polite">
              {insightSentence}
            </p>
            <dl className="insights__stats">
              <div>
                <dt>Avg. stock, smart top 4</dt>
                <dd>{Math.round(insights.avgStockSmartTop4)} units</dd>
              </div>
              <div>
                <dt>Avg. stock, today’s top 4</dt>
                <dd>{Math.round(insights.avgStockLayeredTop4)} units</dd>
              </div>
              <div>
                <dt>New arrivals in smart top 4</dt>
                <dd>{insights.newArrivalsInSmartTop4} of 4</dd>
              </div>
              <div>
                <dt>Low-stock in smart top 4</dt>
                <dd>{insights.lowStockInSmartTop4} of 4</dd>
              </div>
            </dl>
          </section>

          <div className="view-toggle" role="group" aria-label="Choose which ranking to show">
            {(
              [
                ['compare', 'Compare both'],
                ['smart', 'Smart only'],
                ['today', 'Today only'],
              ] as Array<[ViewMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={`rankings rankings--${viewMode}`}>
            {viewMode !== 'today' && (
              <section className="ranking ranking--smart" aria-labelledby="smart-heading">
                <h2 id="smart-heading">Smart sorting</h2>
                <p className="ranking__sub">
                  One score per product. Arrows show movement versus today’s layered rules.
                </p>
                <ol className="card-list">
                  {scored.map((entry) => (
                    <SmartCard key={entry.product.id} entry={entry} />
                  ))}
                </ol>
              </section>
            )}

            {viewMode !== 'smart' && (
              <section className="ranking ranking--today" aria-labelledby="today-heading">
                <h2 id="today-heading">Today: layered rules</h2>
                <p className="ranking__sub">
                  All new arrivals first, then all bestsellers. No credit for being both.
                </p>
                <ol className="layered-list">
                  {layeredOrder.map((entry) => (
                    <LayeredRow key={entry.product.id} entry={entry} />
                  ))}
                </ol>
              </section>
            )}
          </div>
        </div>
      </main>

      <footer className="footer">
        <p>
          Smart Sorting Studio is an independent, unofficial concept built by{' '}
          <strong>Danish Munawar</strong> to explore an idea from Depict’s public roadmap. It is
          not a Depict product, uses no Depict branding, code or data, and every product, price
          and metric shown is invented mock data.
        </p>
      </footer>
    </div>
  );
}
