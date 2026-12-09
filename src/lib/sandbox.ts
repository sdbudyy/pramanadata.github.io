// Sandbox maths: size adjustments, changes, ranks, correlation and the guardrail checks.
// Pure functions shared by the build (first render) and the browser (every change after),
// so both always agree. Data: src/data/sandbox-study-02.json, built by
// research/02-calgary-tech/build_sandbox_data.py.

export type Variable = {
  id: string;
  library: string;
  name: string;
  short: string;
  unit: string;
  source: string;
  rating: number | null;
  geo: 'cma' | 'municipal';
  share?: 'jobs' | 'businesses';
  lq?: boolean;
  perScale?: number;
  censusYears?: number[];
  seriesCaution?: boolean; // the source advises against comparing across years
  note: string;
  years: [number, number];
  values: Record<string, Record<string, number>>;
};

export type Dataset = {
  study: { number: number; title: string; slug: string };
  subject: string;
  places: string[];
  cities: string[];
  periods: { from: number; to: number; label: string }[];
  variables: Variable[];
};

export type ViewId = 'raw' | 'per' | 'share' | 'lq' | 'index';
export type Mode = 'timeline' | 'rank' | 'compare';

export type State = {
  mode: Mode;
  y: string;
  yView: ViewId;
  x: string;
  xView: ViewId;
  year: string; // compare: a year, or 'all'
  from: number;
  to: number;
  hl: string; // comparison place (light blue)
  rankBy: 'pct' | 'abs';
};

export const DEFAULT_STATE: State = {
  mode: 'timeline',
  y: 'tech_workers',
  yView: 'raw',
  x: 'tech_businesses',
  xView: 'raw',
  year: '2025',
  from: 2021,
  to: 2025,
  hl: 'Waterloo',
  rankBy: 'pct',
};

const SHARE_DENOM = { jobs: 'employment', businesses: 'all_businesses' } as const;

export function getVar(ds: Dataset, id: string): Variable {
  return ds.variables.find((v) => v.id === id) ?? ds.variables[0];
}

// The size adjustments a variable supports. Index (start year = 100) is for timelines only.
export function viewsFor(v: Variable, mode: Mode): { id: ViewId; label: string }[] {
  const out: { id: ViewId; label: string }[] = [{ id: 'raw', label: 'Raw count' }];
  if (v.perScale) out.push({ id: 'per', label: v.perScale === 1000 ? 'Per 1,000 residents' : 'Per 100k residents' });
  if (v.share) out.push({ id: 'share', label: v.share === 'jobs' ? 'Share of jobs' : 'Share of businesses' });
  if (v.lq) out.push({ id: 'lq', label: 'LQ vs Canada' });
  if (mode === 'timeline') out.push({ id: 'index', label: 'Index' });
  return out;
}

export function validView(v: Variable, view: ViewId, mode: Mode): ViewId {
  return viewsFor(v, mode).some((o) => o.id === view) ? view : 'raw';
}

// Which other variables a view divides by, so the checks can see every input used.
export function denominators(v: Variable, view: ViewId): string[] {
  if (view === 'per') return ['population'];
  if (view === 'share' && v.share) return [SHARE_DENOM[v.share]];
  if (view === 'lq' && v.share) return [SHARE_DENOM[v.share]];
  return [];
}

export function value(ds: Dataset, v: Variable, view: ViewId, place: string, year: number, base?: number): number | null {
  const raw = v.values[place]?.[String(year)];
  if (raw == null) return null;
  if (view === 'raw') return raw;
  if (view === 'index') {
    const b = base != null ? v.values[place]?.[String(base)] : null;
    return b ? (raw / b) * 100 : null;
  }
  if (view === 'per') {
    const p = getVar(ds, 'population').values[place]?.[String(year)];
    return p ? (raw / p) * (v.perScale ?? 1000) : null;
  }
  if (view === 'share' && v.share) {
    const d = getVar(ds, SHARE_DENOM[v.share]).values[place]?.[String(year)];
    return d ? (raw / d) * 100 : null;
  }
  if (view === 'lq' && v.share) {
    const s = value(ds, v, 'share', place, year);
    const c = value(ds, v, 'share', 'Canada', year);
    return s != null && c ? s / c : null;
  }
  return null;
}

export function yearsOf(v: Variable): number[] {
  const out: number[] = [];
  for (let y = v.years[0]; y <= v.years[1]; y++) out.push(y);
  return out;
}

// Years where a view can actually be computed (e.g. per-resident needs population, from 2019).
export function usableYears(ds: Dataset, v: Variable, view: ViewId): number[] {
  return yearsOf(v).filter((y) => ds.cities.some((c) => value(ds, v, view === 'index' ? 'raw' : view, c, y) != null));
}

export function unitLabel(v: Variable, view: ViewId, base?: number): string {
  if (view === 'per') return `${v.short} per ${v.perScale === 1000 ? '1,000' : '100,000'} residents`;
  if (view === 'share') return `% of ${v.share === 'jobs' ? 'all jobs' : 'all businesses'}`;
  if (view === 'lq') return 'location quotient (Canada = 1)';
  if (view === 'index') return `index, ${base} = 100`;
  return v.unit;
}

export function fmt(n: number | null, v: Variable, view: ViewId): string {
  if (n == null || !isFinite(n)) return '–';
  if (view === 'share') return `${n.toFixed(n < 1 ? 2 : 1)}%`;
  if (view === 'lq') return n.toFixed(2);
  if (view === 'index') return n.toFixed(0);
  const digits = view === 'per' ? (Math.abs(n) < 10 ? 2 : Math.abs(n) < 100 ? 1 : 0) : 0;
  const s = n.toLocaleString('en-CA', { maximumFractionDigits: digits, minimumFractionDigits: digits });
  return v.unit === '$M CAD' && view === 'raw' ? `$${s}M` : s;
}

export const signed = (n: number, digits = 1) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`;

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export type Change = { place: string; from: number | null; to: number | null; abs: number | null; pct: number | null };

export function changes(ds: Dataset, v: Variable, view: ViewId, from: number, to: number): Change[] {
  return ds.cities.map((place) => {
    const a = value(ds, v, view, place, from);
    const b = value(ds, v, view, place, to);
    return {
      place,
      from: a,
      to: b,
      abs: a != null && b != null ? b - a : null,
      pct: a != null && b != null && a !== 0 ? ((b - a) / Math.abs(a)) * 100 : null,
    };
  });
}

export function rankOf(list: Change[], place: string, key: 'pct' | 'abs'): number | null {
  const ok = list.filter((c) => c[key] != null).sort((a, b) => (b[key] as number) - (a[key] as number));
  const i = ok.findIndex((c) => c.place === place);
  return i < 0 ? null : i + 1;
}

// How the subject's rank moves if the window starts in a different year: "what would change the answer".
export function rankAcrossStarts(ds: Dataset, v: Variable, view: ViewId, to: number, key: 'pct' | 'abs') {
  const out: { from: number; rank: number }[] = [];
  for (const from of usableYears(ds, v, view)) {
    if (from >= to) continue;
    const r = rankOf(changes(ds, v, view, from, to), ds.subject, key);
    if (r != null) out.push({ from, rank: r });
  }
  return out;
}

export type Point = { place: string; year: number; x: number; y: number };

export function points(ds: Dataset, s: State): Point[] {
  const xv = getVar(ds, s.x);
  const yv = getVar(ds, s.y);
  const years = s.year === 'all' ? yearsOf(yv) : [Number(s.year)];
  const out: Point[] = [];
  for (const year of years)
    for (const place of ds.cities) {
      const x = value(ds, xv, s.xView, place, year);
      const y = value(ds, yv, s.yView, place, year);
      if (x != null && y != null) out.push({ place, year, x, y });
    }
  return out;
}

export function fit(pts: Point[]) {
  const n = pts.length;
  if (n < 3) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0,
    sxx = 0,
    syy = 0;
  for (const p of pts) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  if (!sxx || !syy) return null;
  const slope = sxy / sxx;
  return { n, r: sxy / Math.sqrt(sxx * syy), slope, intercept: my - slope * mx };
}

export function strength(r: number): string {
  const a = Math.abs(r);
  const dir = r >= 0 ? 'positive' : 'negative';
  if (a < 0.2) return 'no clear link';
  if (a < 0.4) return `weak ${dir}`;
  if (a < 0.7) return `moderate ${dir}`;
  return `strong ${dir}`;
}

// Guardrails. Each check says what it found and how serious it is.
export type Check = { level: 'ok' | 'care' | 'warn'; title: string; text: string; link?: string };

export function checks(ds: Dataset, s: State): Check[] {
  const out: Check[] = [];
  const yv = getVar(ds, s.y);
  const used = [{ v: yv, view: s.yView }];
  if (s.mode === 'compare') used.push({ v: getVar(ds, s.x), view: s.xView });
  const ids = new Set<string>();
  for (const u of used) {
    ids.add(u.v.id);
    denominators(u.v, u.view).forEach((d) => ids.add(d));
  }
  const inputs = [...ids].map((id) => getVar(ds, id));

  // Weakest source: a result is only as strong as its weakest input.
  const rated = inputs.filter((v) => v.rating != null).sort((a, b) => (a.rating as number) - (b.rating as number));
  const weakest = rated[0];
  const acrossYears = s.mode !== 'compare' || s.year === 'all';
  if (weakest) {
    const r = weakest.rating as number;
    const capped = r >= 4 && acrossYears && inputs.some((v) => v.seriesCaution);
    out.push({
      level: r >= 4 && !capped ? 'ok' : r >= 3 ? 'care' : 'warn',
      title: `Weakest source: ${weakest.name}, ${r.toFixed(1)}/5`,
      text: capped
        ? 'Well-rated sources, but business counts are not built for comparing years (see below).'
        : r >= 4
          ? 'High confidence in the inputs.'
          : r >= 3
            ? 'Use with care.'
            : 'Weak data. Treat any pattern as a hint, not a finding.',
    });
  }

  // Business Counts: StatCan advises against using them as a time series.
  if (acrossYears && inputs.some((v) => v.seriesCaution))
    out.push({
      level: 'care',
      title: 'Business counts across years: use with care',
      text: 'StatCan advises against comparing Canadian Business Counts between years, because changes to its business register can move the counts. Treat changes as rough.',
    });

  // Mixed geography: city-limits money against metro-area people.
  const geos = new Set(inputs.map((v) => v.geo));
  if (geos.size > 1)
    out.push({
      level: 'care',
      title: 'Mixed geography',
      text: 'VC data counts the city itself; everything else counts the whole metro area. Per-resident and cross-variable numbers mix the two.',
    });

  if (s.mode === 'compare') {
    const pts = points(ds, s);
    const n = pts.length;
    if (n < 10)
      out.push({ level: 'warn', title: `Only ${n} points`, text: 'Too few to trust a correlation. One city can flip the line.' });
    else if (n < 25)
      out.push({ level: 'care', title: `Small sample: ${n} points`, text: 'Seven cities is a small group. Check whether one city drives the pattern.' });
    if (s.year === 'all')
      out.push({
        level: 'care',
        title: 'Years pooled together',
        text: 'Each city appears several times, so the points are not independent. The real sample is closer to 7 than to n.',
      });
    const dx = denominators(getVar(ds, s.x), s.xView);
    const dy = denominators(yv, s.yView);
    if (dx.length && dx.some((d) => dy.includes(d)))
      out.push({
        level: 'care',
        title: 'Shared denominator',
        text: 'Both axes divide by the same thing, which can create a link that isn’t there.',
      });
    if (s.xView === 'raw' && s.yView === 'raw' && s.x !== s.y)
      out.push({
        level: 'care',
        title: 'Both axes are raw counts',
        text: 'Big cities are big on everything, so raw counts almost always line up. Try a size adjustment to compare like with like.',
      });
    if (s.x === s.y)
      out.push({ level: 'warn', title: 'Same variable on both axes', text: 'Any variable correlates with itself.' });
    out.push({
      level: 'care',
      title: 'Correlation isn’t causation',
      text: 'A link between two variables doesn’t show that one causes the other. A third factor, like city size, can drive both.',
      link: 'learn/#l4',
    });
  } else {
    // Timelines and ranks: survey noise and the Census-to-survey seam.
    if (yv.censusYears) {
      const a = yv.censusYears.includes(s.from);
      const b = yv.censusYears.includes(s.to);
      if (a && b)
        out.push({ level: 'ok', title: 'Exact Census counts', text: 'Both ends of this window are Census years, the most reliable comparison.' });
      else if (a || b)
        out.push({
          level: 'care',
          title: 'Census count against a survey estimate',
          text: `${a ? s.from : s.to} is an exact Census count and ${a ? s.to : s.from} is a survey estimate. The two methods give different levels, so a change across that seam can be bigger or smaller than the real one (2020→2021 dips, 2021→2022 jumps). Compare survey year to survey year to check.`,
        });
      else
        out.push({
          level: 'care',
          title: 'Survey years are noisy',
          text: 'These years are survey estimates. Quarterly estimates carry a noise band of roughly ±9% to ±23% by city (our estimate, not StatCan’s margin of error); annual averages are steadier but a change between two years can still be partly noise.',
        });
    }
    const span = usableYears(ds, yv, s.yView === 'index' ? 'raw' : s.yView);
    if (span.length && span[0] > yv.years[0])
      out.push({
        level: 'care',
        title: `This view starts in ${span[0]}`,
        text: `${yv.name} goes back to ${yv.years[0]}, but the denominator for this view starts in ${span[0]}.`,
      });
  }
  return out;
}

// Nice axis maximum and ticks, always from zero.
export function axis(max: number, count = 4) {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] };
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) as number;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return { max: top, ticks };
}

export function shortNum(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  if (n === 0) return '0';
  if (a >= 10) return String(Math.round(n));
  if (a >= 1) return n.toFixed(1);
  return n.toFixed(2);
}

// State <-> URL query, so any view can be shared as a link.
export function toQuery(s: State): string {
  const p = new URLSearchParams();
  (Object.keys(DEFAULT_STATE) as (keyof State)[]).forEach((k) => {
    if (s[k] !== DEFAULT_STATE[k]) p.set(k, String(s[k]));
  });
  const q = p.toString();
  return q ? `?${q}` : '';
}

export function fromQuery(ds: Dataset, q: string): State {
  const p = new URLSearchParams(q);
  const s: State = { ...DEFAULT_STATE };
  const ids = ds.variables.map((v) => v.id);
  const m = p.get('mode');
  if (m === 'timeline' || m === 'rank' || m === 'compare') s.mode = m;
  if (ids.includes(p.get('y') ?? '')) s.y = p.get('y') as string;
  if (ids.includes(p.get('x') ?? '')) s.x = p.get('x') as string;
  const views = ['raw', 'per', 'share', 'lq', 'index'];
  if (views.includes(p.get('yView') ?? '')) s.yView = p.get('yView') as ViewId;
  if (views.includes(p.get('xView') ?? '')) s.xView = p.get('xView') as ViewId;
  if (p.get('year')) s.year = p.get('year') as string;
  if (p.get('from')) s.from = Number(p.get('from'));
  if (p.get('to')) s.to = Number(p.get('to'));
  if (ds.places.includes(p.get('hl') ?? '')) s.hl = p.get('hl') as string;
  if (p.get('rankBy') === 'abs') s.rankBy = 'abs';
  return normalise(ds, s);
}

// Keep a state valid after any change (views a variable lacks, years outside its range).
export function normalise(ds: Dataset, s: State): State {
  const out = { ...s };
  const yv = getVar(ds, out.y);
  out.yView = validView(yv, out.yView, out.mode);
  out.xView = validView(getVar(ds, out.x), out.xView, out.mode);
  const yrs = usableYears(ds, yv, out.yView === 'index' ? 'raw' : out.yView);
  if (yrs.length) {
    const lo = yrs[0];
    const hi = yrs[yrs.length - 1];
    if (!(out.to >= lo && out.to <= hi)) out.to = hi;
    if (!(out.from >= lo && out.from < out.to)) out.from = Math.max(lo, Math.min(out.to - 1, out.from));
    if (out.from >= out.to) out.from = lo;
  }
  if (out.mode === 'compare' && out.year !== 'all') {
    const common = compareYears(ds, out);
    if (!common.includes(Number(out.year))) out.year = common.length ? String(common[common.length - 1]) : 'all';
  }
  if (!ds.places.includes(out.hl)) out.hl = DEFAULT_STATE.hl;
  return out;
}

export function compareYears(ds: Dataset, s: State): number[] {
  const xs = new Set(usableYears(ds, getVar(ds, s.x), s.xView));
  return usableYears(ds, getVar(ds, s.y), s.yView).filter((y) => xs.has(y));
}
