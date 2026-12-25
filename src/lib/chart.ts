// Hand-made SVG charts. These functions return SVG markup as strings so the
// same code draws the chart at build time and redraws it in the browser when
// someone switches view, hovers or taps. No chart library.

export type LineView = {
  type: 'line';
  id: string;
  label: string;
  short?: string;
  a: number[];
  b: number[];
  yMin: number;
  yMax: number;
  yTicks: number[];
  notes?: string[];
  others?: { label: string; values: number[]; color?: string }[]; // comparison lines the reader can switch on
  census?: number[]; // year indexes that are exact Census counts (ringed markers)
};
export type BarView = {
  type: 'bars';
  id: string;
  label: string;
  short?: string;
  unit: string;
  bars: { label: string; value: number }[];
  caption?: string;
  highlight?: string; // the one bar drawn in orange; default is the largest
};
export type View = LineView | BarView;

export type ChartData = {
  years: string[];
  aShort: string;
  bShort: string;
  annotation?: { index: number; title: string; text: string };
  periods?: { from: number; to: number; label: string }[]; // shaded eras, in years (fractions allowed)
};

export type Layout = {
  w: number;
  h: number;
  x0: number; // plot left
  x1: number; // plot right
  yTop: number; // top of plot (yMax)
  yBase: number; // axis line (yMin)
  yearY: number; // baseline of year labels
  tickX: number; // right edge of y labels
  font: number;
  mobile: boolean;
};

// Sizes copied from the mockups (StudyPage desktop, StudyFromX phone).
export const DESKTOP: Layout = { w: 1100, h: 320, x0: 50, x1: 1090, yTop: 30, yBase: 290, yearY: 312, tickX: 40, font: 12, mobile: false };
export const MOBILE: Layout = { w: 330, h: 214, x0: 30, x1: 326, yTop: 20, yBase: 190, yearY: 207, tickX: 24, font: 10, mobile: true };

export const C = {
  accent: '#FF7A3D',
  second: '#9CD3F0',
  grid: '#24474A',
  axis: '#4A7176',
  muted: '#8FA6A0',
  text2: '#B3C2BB',
  text: '#ECE6D6',
  bg: '#10282B',
  panel: '#0C2124',
  warn: '#FFB08A',
};
const MONO = 'IBM Plex Mono, monospace';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const f = (n: number) => (Math.round(n * 10) / 10).toString();

export function xAt(L: Layout, i: number, n: number) {
  return n <= 1 ? L.x0 : L.x0 + (i / (n - 1)) * (L.x1 - L.x0);
}
export function yAt(L: Layout, v: LineView, value: number) {
  return L.yBase - ((value - v.yMin) / (v.yMax - v.yMin)) * (L.yBase - L.yTop);
}

/** Layout with room on the right for the labels of context lines. */
export function fitLayout(L: Layout, v?: { others?: unknown[] }) {
  return v?.others?.length ? { ...L, x1: L.x1 - (L.mobile ? 62 : 104) } : L;
}

/** Nearest year index for an x position in viewBox units. */
export function indexAt(L: Layout, x: number, n: number) {
  const t = (x - L.x0) / (L.x1 - L.x0);
  return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
}

/** Which year labels to print: all on desktop; about four on a phone. */
function yearLabels(L: Layout, years: string[]) {
  const n = years.length;
  if (!L.mobile && n <= 12) return years.map((y, i) => ({ i, t: y }));
  const step = Math.max(1, Math.ceil((n - 1) / 4));
  const out: { i: number; t: string }[] = [];
  const gap = (L.x1 - L.x0) / (n - 1); // pixels between neighbouring years
  for (let i = 0; i < n - 1; i += step) {
    if ((n - 1 - i) * gap < 40) break; // would crowd the final year's label
    out.push({ i, t: i === 0 ? years[i] : `’${years[i].slice(-2)}` });
  }
  out.push({ i: n - 1, t: `’${years[n - 1].slice(-2)}` });
  return out;
}

// Print a value as written in the data (up to two decimals), never rounded further.
function fmt(v: number) {
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString('en-CA');
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/** The text in the value pill, e.g. "2023 · 121 / 109" on phones. */
export function tipText(c: ChartData, v: LineView, i: number, mobile: boolean) {
  return mobile
    ? `${c.years[i]} · ${fmt(v.a[i])} / ${fmt(v.b[i])}`
    : `${c.years[i]} · ${c.aShort} ${fmt(v.a[i])} · ${c.bShort} ${fmt(v.b[i])}`;
}

/** Inner markup of the main line chart. `sel` is the year being read (null = none). */
export function lineSvg(L0: Layout, c: ChartData, v: LineView, sel: number | null, show: string[] = []) {
  const L = fitLayout(L0, v);
  const n = c.years.length;
  const vis = (v.others ?? []).filter((o) => show.includes(o.label));
  const parts: string[] = [];
  const anchorEnd = (i: number) => (i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle');

  // Shaded eras (e.g. COVID). Years are converted to positions on the year axis.
  const y0 = Number(c.years[0]);
  (c.periods ?? []).forEach((p, k) => {
    const a = Math.max(0, p.from - y0), b = Math.min(n - 1, p.to - y0);
    if (!(b > a) || Number.isNaN(a)) return;
    const xa = xAt(L, a, n), xb = xAt(L, b, n);
    parts.push(
      `<rect x="${f(xa)}" y="${L.yTop - 6}" width="${f(xb - xa)}" height="${f(L.yBase - L.yTop + 6)}" fill="${k % 2 ? C.text : C.second}" fill-opacity="${k % 2 ? 0.03 : 0.08}"/>`,
      `<text x="${f(xa + 6)}" y="${L.yTop + (L.mobile ? 6 : 10)}" font-family="${MONO}" font-size="${L.mobile ? 9 : 11}" fill="${C.muted}" letter-spacing=".04em">${esc(L.mobile && xb - xa < 60 ? p.label.split(' ')[0] : p.label)}</text>`,
    );
  });

  // Grid and axis
  parts.push(`<g stroke="${C.grid}" stroke-width="1">`);
  for (const t of v.yTicks) if (t !== v.yMin) parts.push(`<line x1="${L.x0}" y1="${f(yAt(L, v, t))}" x2="${L.x1}" y2="${f(yAt(L, v, t))}"/>`);
  parts.push(`</g><line x1="${L.x0}" y1="${L.yBase}" x2="${L.x1}" y2="${L.yBase}" stroke="${C.axis}" stroke-width="1"/>`);

  // Labels
  parts.push(`<g font-family="${MONO}" font-size="${L.font}" fill="${C.muted}">`);
  for (const t of v.yTicks) parts.push(`<text x="${L.tickX}" y="${f(yAt(L, v, t) + L.font / 3)}" text-anchor="end">${fmt(t)}</text>`);
  for (const { i, t } of yearLabels(L, c.years))
    parts.push(`<text x="${f(xAt(L, i, n))}" y="${L.yearY}" text-anchor="${anchorEnd(i)}">${esc(t)}</text>`);
  parts.push(`</g>`);

  const pts = (arr: number[]) => arr.map((val, i) => `${f(xAt(L, i, n))},${f(yAt(L, v, val))}`).join(' ');
  const ann = c.annotation;

  // Desktop: annotation box, placed where it does not cover a line.
  if (!L.mobile && ann) {
    const ax = xAt(L, ann.index, n);
    const bw = Math.max(ann.title.length, ann.text.length) * 7.3 + 24;
    const bh = 56;
    const bx = Math.max(L.x0 + 4, Math.min(L.x1 - bw, ax - 34));
    const clear = (by: number) => {
      for (let k = 0; k <= (n - 1) * 4; k++) {
        const t = k / 4;
        const i0 = Math.floor(t), i1 = Math.min(n - 1, i0 + 1), fr = t - i0;
        const x = xAt(L, t, n);
        if (x < bx - 4 || x > bx + bw + 4) continue;
        for (const arr of [v.a, v.b]) {
          const y = yAt(L, v, arr[i0] + (arr[i1] - arr[i0]) * fr);
          if (y > by - 6 && y < by + bh + 6) return false;
        }
      }
      return true;
    };
    const by = [L.yTop + 10, L.yBase - bh - 14, L.yTop + 70].find(clear) ?? L.yTop + 10;
    parts.push(
      `<line x1="${f(ax)}" y1="${L.yTop}" x2="${f(ax)}" y2="${L.yBase}" stroke="${C.axis}" stroke-width="1" stroke-dasharray="2 4"/>`,
      `<rect x="${f(bx)}" y="${by}" width="${f(bw)}" height="${bh}" rx="6" fill="${C.bg}" stroke="${C.axis}"/>`,
      `<g font-family="${MONO}" font-size="12"><text x="${f(bx + 12)}" y="${by + 22}" fill="${C.muted}">${esc(ann.title)}</text><text x="${f(bx + 12)}" y="${by + 42}" fill="${C.text}">${esc(ann.text)}</text></g>`,
    );
  }

  if (sel !== null) {
    const sx = xAt(L, sel, n);
    parts.push(`<line x1="${f(sx)}" y1="${L.yTop - 4}" x2="${f(sx)}" y2="${L.yBase}" stroke="${C.text}" stroke-width="1" stroke-dasharray="2 3" opacity=".6"/>`);
  }

  // Comparison lines the reader switched on, each in its own colour, labelled at the right edge.
  if (v.others?.length) {
    const fsO = L.mobile ? 9 : 11;
    const ends = [
      { label: c.aShort, y: yAt(L, v, v.a[n - 1]), fill: C.accent, bold: true },
      { label: c.bShort, y: yAt(L, v, v.b[n - 1]), fill: C.second, bold: false },
      ...vis.map((o) => ({ label: o.label, y: yAt(L, v, o.values[n - 1]), fill: o.color ?? C.muted, bold: false })),
    ];
    for (const o of vis)
      parts.push(`<polyline points="${pts(o.values)}" fill="none" stroke="${o.color ?? C.axis}" stroke-width="${L.mobile ? 1.6 : 2}" stroke-linejoin="round" stroke-opacity=".9"/>`);
    ends.sort((p, q) => p.y - q.y);
    const minGap = fsO + 2;
    for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < minGap) ends[k].y = ends[k - 1].y + minGap;
    const over = ends[ends.length - 1].y - (L.yBase + 4);
    if (over > 0) ends.forEach((e) => (e.y -= over));
    parts.push(`<g font-family="${MONO}" font-size="${fsO}">`);
    for (const e of ends)
      parts.push(`<text x="${f(L.x1 + 6)}" y="${f(e.y + fsO / 3)}" fill="${e.fill}"${e.bold ? ' font-weight="700"' : ''}>${esc(e.label)}</text>`);
    parts.push(`</g>`);
  }

  // Lines: second series first so the lead series sits on top.
  parts.push(
    `<polyline points="${pts(v.b)}" fill="none" stroke="${C.second}" stroke-width="2.5" stroke-dasharray="${L.mobile ? '6 4' : '7 5'}"/>`,
    `<polyline points="${pts(v.a)}" fill="none" stroke="${C.accent}" stroke-width="3"/>`,
  );

  // Exact Census years: ringed markers on every line.
  for (const i of v.census ?? []) {
    if (i < 0 || i >= n) continue;
    const cx = f(xAt(L, i, n));
    for (const o of vis) parts.push(`<circle cx="${cx}" cy="${f(yAt(L, v, o.values[i]))}" r="${L.mobile ? 2.5 : 3}" fill="${C.panel}" stroke="${o.color ?? C.axis}" stroke-width="1.5"/>`);
    parts.push(
      `<circle cx="${cx}" cy="${f(yAt(L, v, v.b[i]))}" r="${L.mobile ? 3.5 : 4.5}" fill="${C.panel}" stroke="${C.second}" stroke-width="2"/>`,
      `<circle cx="${cx}" cy="${f(yAt(L, v, v.a[i]))}" r="${L.mobile ? 4 : 5}" fill="${C.panel}" stroke="${C.accent}" stroke-width="2.5"/>`,
    );
  }

  if (sel !== null) {
    const sx = xAt(L, sel, n);
    const r = L.mobile ? 5 : 6;
    parts.push(
      `<circle cx="${f(sx)}" cy="${f(yAt(L, v, v.a[sel]))}" r="${r}" fill="${C.accent}" stroke="${C.panel}" stroke-width="2"/>`,
      `<circle cx="${f(sx)}" cy="${f(yAt(L, v, v.b[sel]))}" r="${r - 0.5}" fill="${C.second}" stroke="${C.panel}" stroke-width="2"/>`,
    );
  }

  // Phone: numbered marker on the annotated year (the note sits under the chart).
  if (L.mobile && ann) {
    const mx = xAt(L, ann.index, n), my = yAt(L, v, v.a[ann.index]);
    parts.push(
      `<circle cx="${f(mx)}" cy="${f(my)}" r="9" fill="${C.bg}" stroke="${C.text}"/>`,
      `<text x="${f(mx)}" y="${f(my + 3.5)}" text-anchor="middle" font-family="${MONO}" font-size="10" fill="${C.text}">1</text>`,
    );
  }

  if (sel !== null) {
    const sx = xAt(L, sel, n);
    const text = tipText(c, v, sel, L.mobile);
    const fs = L.mobile ? 10.5 : 13;
    const tw = text.length * fs * 0.62 + (L.mobile ? 14 : 22);
    const th = L.mobile ? 20 : 26;
    const tx = Math.max(L.x0, Math.min(L.x1 - tw, sx - tw / 2));
    parts.push(
      `<rect x="${f(tx)}" y="${L.mobile ? 0 : 0}" width="${f(tw)}" height="${th}" rx="4" fill="${C.text}"/>`,
      `<text x="${f(tx + tw / 2)}" y="${L.mobile ? 14 : 18}" text-anchor="middle" font-family="${MONO}" font-size="${fs}" font-weight="600" fill="${C.bg}">${esc(text)}</text>`,
    );
  }
  return parts.join('');
}

/** Inner markup of a ranked horizontal bar chart (largest in orange). Bars start at zero. */
export function hbarsSvg(L: { w: number; mobile: boolean }, bars: { label: string; value: number }[], unit: string, highlight?: string) {
  // Bars grow from a zero line; negative values extend left of it.
  const max = Math.max(...bars.map((b) => b.value), 0);
  const min = Math.min(...bars.map((b) => b.value), 0);
  const span = max - min || 1;
  const top = highlight != null ? bars.findIndex((b) => b.label === highlight) : bars.reduce((m, b, i) => (b.value > bars[m].value ? i : m), 0);
  const fs = L.mobile ? 12 : 13;
  const longest = Math.max(...bars.map((b) => b.label.length));
  const lx = Math.max(44, longest * fs * 0.62 + 12);
  const valW = 70;
  const negW = min < 0 ? 56 : 0; // room for a value label left of a negative bar
  const bh = L.mobile ? 22 : 24;
  const gap = L.mobile ? 14 : 26;
  const plotW = L.w - lx - valW - negW;
  const x0 = lx + negW + (-min / span) * plotW;
  const parts: string[] = [];
  if (min < 0) parts.push(`<line x1="${f(x0)}" y1="0" x2="${f(x0)}" y2="${8 + bars.length * (bh + gap) - gap + 8}" stroke="${C.axis}"/>`);
  bars.forEach((b, i) => {
    const y = 8 + i * (bh + gap);
    const w = (Math.abs(b.value) / span) * plotW;
    const x = b.value >= 0 ? x0 : x0 - w;
    const value = `${b.value > 0 && unit.includes('pt') ? '+' : ''}${fmt(b.value)}${unit}`;
    const tx = b.value >= 0 ? x0 + w + 6 : x - 6;
    parts.push(
      `<text x="0" y="${y + bh / 2 + fs / 3}" font-family="${MONO}" font-size="${fs}" fill="${i === top && highlight != null ? C.accent : C.text2}"${i === top && highlight != null ? ' font-weight="700"' : ''}>${esc(b.label)}</text>`,
      `<rect x="${f(x)}" y="${y}" width="${f(w)}" height="${bh}" rx="3" fill="${i === top ? C.accent : C.axis}"/>`,
      `<text x="${f(tx)}" y="${y + bh / 2 + fs / 3}" text-anchor="${b.value >= 0 ? 'start' : 'end'}" font-family="${MONO}" font-size="${fs}" fill="${C.text}">${esc(value)}</text>`,
    );
  });
  const h = 8 + bars.length * (bh + gap) - gap + 8;
  return { h, inner: parts.join('') };
}

/**
 * Inner markup of a paired horizontal bar chart: two values per row (orange = first series,
 * light blue = second), from a shared zero line. `highlight` names the row to emphasise.
 */
export function pairsSvg(
  L: { w: number; mobile: boolean },
  rows: { label: string; value: number; value2?: number }[],
  unit: string,
  highlight?: string,
  signed = true, // false for plain levels: "36%", not "+36%"
) {
  const vals = rows.flatMap((r) => [r.value, r.value2 ?? 0]);
  const max = Math.max(...vals, 0);
  const min = Math.min(...vals, 0);
  const span = max - min || 1;
  const fs = L.mobile ? 11 : 13;
  const longest = Math.max(...rows.map((r) => r.label.length));
  const lx = Math.max(44, longest * fs * 0.62 + 14);
  const valW = L.mobile ? 48 : 60;
  const negW = min < 0 ? (L.mobile ? 40 : 48) : 0;
  const bh = L.mobile ? 11 : 14;
  const inner = 3;
  const gap = L.mobile ? 14 : 20;
  const rowH = bh * 2 + inner;
  const plotW = L.w - lx - valW - negW;
  const x0 = lx + negW + (-min / span) * plotW;
  const h = 8 + rows.length * (rowH + gap) - gap + 8;
  const parts: string[] = [`<line x1="${f(x0)}" y1="2" x2="${f(x0)}" y2="${h - 2}" stroke="${C.axis}"/>`];
  const bar = (v: number, y: number, fill: string, bold: boolean) => {
    const w = (Math.abs(v) / span) * plotW;
    const x = v >= 0 ? x0 : x0 - w;
    const tx = v >= 0 ? x0 + w + 5 : x - 5;
    const label = `${signed && v > 0 ? '+' : ''}${fmt(v)}${unit}`;
    return (
      `<rect x="${f(x)}" y="${f(y)}" width="${f(Math.max(w, 1.5))}" height="${bh}" rx="2" fill="${fill}"/>` +
      `<text x="${f(tx)}" y="${f(y + bh / 2 + (fs - 2) / 3)}" text-anchor="${v >= 0 ? 'start' : 'end'}" font-family="${MONO}" font-size="${fs - 2}" fill="${C.text}"${bold ? ' font-weight="700"' : ''}>${esc(label)}</text>`
    );
  };
  rows.forEach((r, i) => {
    const y = 8 + i * (rowH + gap);
    const hot = r.label === highlight;
    if (hot) parts.push(`<rect x="0" y="${f(y - gap / 2 + 2)}" width="${L.w}" height="${f(rowH + gap - 4)}" rx="6" fill="${C.accent}" fill-opacity="0.08"/>`);
    parts.push(
      `<text x="${hot ? 8 : 0}" y="${f(y + rowH / 2 + fs / 3)}" font-family="${MONO}" font-size="${fs}" fill="${hot ? C.accent : C.text2}"${hot ? ' font-weight="700"' : ''}>${esc(r.label)}</text>`,
      bar(r.value, y, C.accent, hot),
    );
    if (r.value2 != null) parts.push(bar(r.value2, y + bh + inner, C.second, hot));
  });
  return { h, inner: parts.join('') };
}

/** Inner markup of a vertical bar chart from zero, with an optional reference line. */
export function vbarsSvg(
  L: { w: number; mobile: boolean },
  bars: { label: string; value: number }[],
  unit: string,
  refLine?: { value: number; label: string },
) {
  const h = L.mobile ? 170 : 200;
  const base = h - 20;
  const plotTop = 16;
  const max = Math.max(...bars.map((b) => b.value), refLine?.value ?? 0) * 1.12 || 1;
  const y = (v: number) => base - (v / max) * (base - plotTop);
  const slot = L.w / bars.length;
  const bw = Math.min(L.mobile ? 38 : 50, slot * 0.66);
  const top = bars.reduce((m, b, i) => (b.value > bars[m].value ? i : m), 0);
  const fs = L.mobile ? 10 : 12;
  const parts: string[] = [`<line x1="0" y1="${base}" x2="${L.w}" y2="${base}" stroke="${C.axis}"/>`];
  bars.forEach((b, i) => {
    const cx = slot * i + slot / 2;
    parts.push(
      `<rect x="${f(cx - bw / 2)}" y="${f(y(b.value))}" width="${f(bw)}" height="${f(base - y(b.value))}" rx="3" fill="${i === top ? C.accent : C.axis}"/>`,
      `<text x="${f(cx)}" y="${f(y(b.value) - 5)}" text-anchor="middle" font-family="${MONO}" font-size="${fs}" fill="${C.text}">${esc(fmt(b.value) + unit)}</text>`,
      `<text x="${f(cx)}" y="${base + 14}" text-anchor="middle" font-family="${MONO}" font-size="${fs}" fill="${C.muted}">${esc(b.label)}</text>`,
    );
  });
  if (refLine) {
    const ry = y(refLine.value);
    parts.push(
      `<line x1="0" y1="${f(ry)}" x2="${L.w}" y2="${f(ry)}" stroke="${C.warn}" stroke-dasharray="4 4"/>`,
      `<text x="2" y="${f(ry - 6)}" font-family="${MONO}" font-size="${fs}" fill="${C.warn}">${esc(refLine.label)}</text>`,
    );
  }
  return { h, inner: parts.join('') };
}

/** Plain-language description for screen readers. */
export function lineLabel(c: ChartData & { aLabel: string; bLabel: string }, v: LineView) {
  const n = c.years.length - 1;
  return `Line chart, ${c.years[0]} to ${c.years[n]}. ${c.aLabel} goes from ${fmt(v.a[0])} to ${fmt(v.a[n])}; ${c.bLabel} goes from ${fmt(v.b[0])} to ${fmt(v.b[n])}.`;
}

// Homepage hero (mockup LayoutHomeA): the latest study's lines, with the
// end-point gap called out. Plot stops short of the right edge to leave room.
export const HERO_D: Layout = { w: 1150, h: 280, x0: 50, x1: 1080, yTop: 30, yBase: 250, yearY: 272, tickX: 40, font: 12, mobile: false };
export const HERO_M: Layout = { w: 330, h: 214, x0: 30, x1: 300, yTop: 20, yBase: 190, yearY: 207, tickX: 24, font: 10, mobile: true };

export function heroSvg(L: Layout, c: ChartData, v: LineView, callout: { value: string; label: string }) {
  const n = c.years.length;
  const base = lineSvg(L, { ...c, annotation: undefined }, v, null);
  const x = xAt(L, n - 1, n);
  const ya = yAt(L, v, v.a[n - 1]);
  const yb = yAt(L, v, v.b[n - 1]);
  const top = Math.min(ya, yb);
  const bottom = Math.max(ya, yb);
  const big = L.mobile ? 20 : 30;
  const small = L.mobile ? 10 : 12;
  // Find a spot for the value + label block that no line passes through:
  // above the higher end point, between the two, or below the lower one.
  const textW = Math.max(callout.value.length * big * 0.62, callout.label.length * small * 0.62);
  const blockH = big + small + 8;
  const x0 = x - 14 - textW;
  const hits = (y0: number, y1: number) => {
    for (let k = 0; k <= (n - 1) * 8; k++) {
      const t = k / 8, i0 = Math.floor(t), i1 = Math.min(n - 1, i0 + 1), fr = t - i0;
      const px = xAt(L, t, n);
      if (px < x0 - 4 || px > x + 4) continue;
      for (const arr of [v.a, v.b]) {
        const py = yAt(L, v, arr[i0] + (arr[i1] - arr[i0]) * fr);
        if (py > y0 - 4 && py < y1 + 4) return true;
      }
    }
    return false;
  };
  const want = top - 10 - blockH;
  const tops: number[] = [];
  for (let t = 0; t + blockH <= L.yBase - 4; t += 2) tops.push(t);
  tops.sort((p, q) => Math.abs(p - want) - Math.abs(q - want));
  const bt = tops.find((t) => !hits(t, t + blockH)) ?? Math.max(0, want);
  const vy = bt + big * 0.85;
  const ly = vy + small + 6;
  const lx = x - 14;
  return (
    base +
    `<line x1="${f(x)}" y1="${f(top + 7)}" x2="${f(x)}" y2="${f(bottom - 7)}" stroke="${C.muted}" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<circle cx="${f(x)}" cy="${f(ya)}" r="${L.mobile ? 4 : 5}" fill="${C.accent}"/>` +
    `<circle cx="${f(x)}" cy="${f(yb)}" r="${L.mobile ? 3.5 : 4.5}" fill="${C.second}"/>` +
    `<g font-family="${MONO}" text-anchor="end"><text x="${f(x - 14)}" y="${f(vy)}" font-size="${big}" font-weight="600" fill="${C.accent}" paint-order="stroke" stroke="${C.panel}" stroke-width="6">${esc(callout.value)}</text>` +
    `<text x="${f(lx)}" y="${f(ly)}" font-size="${small}" fill="${C.text2}" paint-order="stroke" stroke="${C.panel}" stroke-width="4">${esc(callout.label)}</text></g>`
  );
}
