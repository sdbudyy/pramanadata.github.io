// Sandbox drawing: returns SVG/HTML strings for the chart and the results panel.
// Used for the first render at build time and for every redraw in the browser.
import {
  type Dataset,
  type State,
  type Variable,
  type ViewId,
  axis,
  changes,
  checks,
  fit,
  fmt,
  getVar,
  ordinal,
  points,
  rankAcrossStarts,
  rankOf,
  shortNum,
  signed,
  strength,
  unitLabel,
  usableYears,
  value,
} from './sandbox';

export const COLOURS = { subject: '#FF7A3D', hl: '#9CD3F0', other: '#5E8085', canada: '#B3C2BB' };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function colourOf(ds: Dataset, s: State, place: string) {
  if (place === ds.subject) return COLOURS.subject;
  if (place === s.hl) return COLOURS.hl;
  if (place === 'Canada') return COLOURS.canada;
  return COLOURS.other;
}

// Draw order: grey first, then the comparison, then the subject on top.
function order(ds: Dataset, s: State, places: string[]) {
  const w = (p: string) => (p === ds.subject ? 3 : p === s.hl ? 2 : p === 'Canada' ? 1 : 0);
  return [...places].sort((a, b) => w(a) - w(b));
}

// Push labels apart vertically so they never overlap.
function spread<T extends { y: number }>(items: T[], gapOf: (a: T, b: T) => number, lo: number, hi: number) {
  items.sort((a, b) => a.y - b.y);
  if (items.length && items[0].y < lo) items[0].y = lo;
  for (let i = 1; i < items.length; i++) {
    const g = gapOf(items[i - 1], items[i]);
    if (items[i].y - items[i - 1].y < g) items[i].y = items[i - 1].y + g;
  }
  const over = items.length ? items[items.length - 1].y - hi : 0;
  if (over > 0) {
    items[items.length - 1].y -= over;
    for (let i = items.length - 2; i >= 0; i--) {
      const g = gapOf(items[i], items[i + 1]);
      if (items[i + 1].y - items[i].y < g) items[i].y = items[i + 1].y - g;
    }
  }
}

// A label tag. Key places (subject, comparison) get a solid pill in their colour with dark text, so they
// stay readable over lines, dots and the fitted line. Others get plain text with a halo.
const tagW = (text: string) => Math.round(text.length * 7.6 + 14);
function tag(x: number, y: number, text: string, colour: string, key: boolean, anchor: 'start' | 'end' = 'start') {
  if (!key) return `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${colour}" class="sb-lab">${esc(text)}</text>`;
  const w = tagW(text);
  const left = anchor === 'start' ? x - 4 : x - w + 4;
  return (
    `<g class="sb-tag"><rect x="${left}" y="${y - 14}" width="${w}" height="20" rx="5" fill="${colour}"/>` +
    `<text x="${left + w / 2}" y="${y + 0.5}" text-anchor="middle" fill="#10282B" class="sb-lab strong">${esc(text)}</text></g>`
  );
}

export function timelineSvg(ds: Dataset, s: State, W = 720): string {
  const narrow = W < 560;
  const v = getVar(ds, s.y);
  const view = s.yView;
  const years = usableYears(ds, v, view === 'index' ? 'raw' : view);
  const H = narrow ? 320 : 380;
  const m = { l: narrow ? 40 : 52, r: narrow ? 74 : 104, t: 20, b: 34 };
  const showCanada = view !== 'raw' && view !== 'index' && v.values.Canada != null;
  const places = [...ds.cities, ...(showCanada ? ['Canada'] : [])];
  const val = (p: string, y: number) => value(ds, v, view, p, y, s.from);
  let max = 0;
  for (const p of places) for (const y of years) max = Math.max(max, val(p, y) ?? 0);
  const ax = axis(max * 1.04);
  const x0 = years[0];
  const x1 = years[years.length - 1];
  const X = (y: number) => m.l + ((y - x0) / Math.max(1, x1 - x0)) * (W - m.l - m.r);
  const Y = (n: number) => H - m.b - (n / ax.max) * (H - m.t - m.b);
  const parts: string[] = [];

  // Eras (COVID) behind everything
  for (const pd of ds.periods) {
    const a = Math.max(pd.from, x0);
    const b = Math.min(pd.to, x1);
    if (b > a)
      parts.push(
        `<rect x="${X(a)}" y="${m.t}" width="${X(b) - X(a)}" height="${H - m.t - m.b}" fill="#ECE6D6" opacity="0.05"/>` +
          `<text x="${X(a) + 6}" y="${m.t + 14}" class="sb-era">${esc(pd.label)}</text>`,
      );
  }
  // Grid and axis labels
  for (const t of ax.ticks)
    parts.push(
      `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t === 0 ? '#4A7176' : '#24474A'}"/>` +
        `<text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end" class="sb-tick">${shortNum(t)}</text>`,
    );
  if (view === 'index' && 100 <= ax.max)
    parts.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${Y(100)}" y2="${Y(100)}" stroke="#8FA6A0" stroke-dasharray="3 4"/>`);
  const every = (W - m.l - m.r) / Math.max(1, years.length - 1) < 40 ? 2 : 1;
  years.forEach((y, i) => {
    if ((years.length - 1 - i) % every === 0)
      parts.push(`<text x="${X(y)}" y="${H - 12}" text-anchor="middle" class="sb-tick">${narrow ? `’${String(y).slice(2)}` : y}</text>`);
  });
  // Window markers
  for (const y of [s.from, s.to])
    if (y >= x0 && y <= x1) parts.push(`<line x1="${X(y)}" x2="${X(y)}" y1="${m.t}" y2="${H - m.b}" stroke="#4A7176" stroke-dasharray="2 4"/>`);

  const labels: { y: number; text: string; colour: string; strong: boolean }[] = [];
  for (const p of order(ds, s, places)) {
    const c = colourOf(ds, s, p);
    const key = p === ds.subject || p === s.hl;
    let d = '';
    let pen = false;
    for (const y of years) {
      const n = val(p, y);
      if (n == null) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${X(y).toFixed(1)},${Y(n).toFixed(1)}`;
      pen = true;
    }
    const width = p === ds.subject ? 3 : key ? 2.5 : 1.5;
    const dash = p === 'Canada' ? ' stroke-dasharray="6 5"' : '';
    parts.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${width}" stroke-linejoin="round"${dash}/>`);
    if (key)
      for (const y of years) {
        const n = val(p, y);
        if (n == null) continue;
        const census = v.censusYears?.includes(y) && view !== 'index';
        parts.push(
          census
            ? `<circle cx="${X(y)}" cy="${Y(n)}" r="5.5" fill="#10282B" stroke="${c}" stroke-width="2.5"/>`
            : `<circle cx="${X(y)}" cy="${Y(n)}" r="2.6" fill="${c}"/>`,
        );
      }
    const last = [...years].reverse().find((y) => val(p, y) != null);
    if (last != null && (!narrow || key || p === 'Canada')) labels.push({ y: Y(val(p, last) as number) + 4, text: p, colour: key || p === 'Canada' ? c : '#8FA6A0', strong: key });
  }
  // Key tags need more room than plain labels.
  spread(labels, (a, b) => (a.strong || b.strong ? 23 : 14), m.t + 14, H - m.b);
  for (const l of labels) parts.push(tag(W - m.r + 10, l.y, l.text, l.colour, l.strong));

  // Hover / tap columns
  const step = (W - m.l - m.r) / Math.max(1, years.length - 1);
  parts.push(`<line class="sb-guide" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="#ECE6D6" stroke-opacity="0.35" visibility="hidden"/>`);
  for (const y of years)
    parts.push(
      `<rect class="sb-hit" data-year="${y}" data-x="${X(y)}" x="${X(y) - step / 2}" y="${m.t}" width="${step}" height="${H - m.t - m.b}" fill="transparent"/>`,
    );

  const label = `${v.name}, ${unitLabel(v, view, s.from)}, ${years[0]} to ${years[years.length - 1]}, for ${ds.cities.length} metro areas. ${ds.subject} in orange, ${s.hl} in light blue.`;
  return `<svg class="sb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join('')}</svg>`;
}

export function readout(ds: Dataset, s: State, year: number): string {
  const v = getVar(ds, s.y);
  const show = [ds.subject, s.hl, ...(s.yView !== 'raw' && s.yView !== 'index' && v.values.Canada ? ['Canada'] : [])].filter(
    (p, i, a) => a.indexOf(p) === i,
  );
  const census = v.censusYears?.includes(year) ? ' · Census count' : v.censusYears ? ' · survey estimate' : '';
  return (
    `<span class="mono">${year}${census}</span>` +
    show
      .map((p) => `<span><i style="background:${colourOf(ds, s, p)}"></i>${esc(p)} <b class="mono">${fmt(value(ds, v, s.yView, p, year, s.from), v, s.yView)}</b></span>`)
      .join('')
  );
}

export function rankHtml(ds: Dataset, s: State): string {
  const v = getVar(ds, s.y);
  const list = changes(ds, v, s.yView, s.from, s.to);
  const key = s.rankBy;
  const ok = list.filter((c) => c[key] != null).sort((a, b) => (b[key] as number) - (a[key] as number));
  const missing = list.filter((c) => c[key] == null);
  const vals = ok.map((c) => c[key] as number);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const span = hi - lo || 1;
  const zero = ((0 - lo) / span) * 100;
  const absFmt = (n: number | null) => (n == null ? '–' : (n >= 0 ? '+' : '−') + fmt(Math.abs(n), v, s.yView).replace(/^\+/, ''));
  const rows = ok
    .map((c, i) => {
      const n = c[key] as number;
      const left = n >= 0 ? zero : ((n - lo) / span) * 100;
      const width = (Math.abs(n) / span) * 100;
      const col = colourOf(ds, s, c.place);
      return (
        `<li class="${c.place === ds.subject ? 'is-subject' : c.place === s.hl ? 'is-hl' : ''}">` +
        `<span class="rk mono">${i + 1}</span><span class="nm">${esc(c.place)}</span>` +
        `<span class="track"><span class="zero" style="left:${zero}%"></span><span class="bar" style="left:${left}%;width:${Math.max(width, 0.6)}%;background:${col}"></span></span>` +
        `<span class="vals mono"><b>${c.pct == null ? '–' : signed(c.pct, 1) + '%'}</b><span>${absFmt(c.abs)}</span></span></li>`
      );
    })
    .join('');
  const miss = missing.length ? `<p class="sb-note">No data for ${missing.map((c) => esc(c.place)).join(', ')} in this window.</p>` : '';
  return (
    `<div class="sb-rank" role="img" aria-label="${esc(`Change in ${v.name.toLowerCase()} from ${s.from} to ${s.to}, ranked by ${key === 'pct' ? 'percent change' : 'amount added'}`)}">` +
    `<div class="sb-rank-head mono"><span>Ranked by ${key === 'pct' ? '% change' : 'amount added'}</span><span>% change · added</span></div>` +
    `<ol>${rows}</ol>${miss}</div>`
  );
}

const axisName = (v: Variable, view: ViewId) =>
  view === 'raw' ? `${v.name} (${v.unit})` : view === 'share' || view === 'lq' ? `${v.name}, ${unitLabel(v, view)}` : unitLabel(v, view);

export function scatterSvg(ds: Dataset, s: State, W = 720): string {
  const narrow = W < 560;
  const xv = getVar(ds, s.x);
  const yv = getVar(ds, s.y);
  const pts = points(ds, s);
  const H = narrow ? 360 : 420;
  const m = { l: narrow ? 44 : 60, r: narrow ? 14 : 24, t: 24, b: 52 };
  const ax = axis(Math.max(0, ...pts.map((p) => p.x)) * 1.06);
  const ay = axis(Math.max(0, ...pts.map((p) => p.y)) * 1.06);
  const X = (n: number) => m.l + (n / ax.max) * (W - m.l - m.r);
  const Y = (n: number) => H - m.b - (n / ay.max) * (H - m.t - m.b);
  const parts: string[] = [];
  for (const t of ay.ticks)
    parts.push(
      `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t === 0 ? '#4A7176' : '#24474A'}"/><text x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end" class="sb-tick">${shortNum(t)}</text>`,
    );
  for (const t of ax.ticks)
    parts.push(
      `<line x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${H - m.b}" stroke="${t === 0 ? '#4A7176' : '#1C3B3E'}"/><text x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle" class="sb-tick">${shortNum(t)}</text>`,
    );
  parts.push(`<text x="${(m.l + W - m.r) / 2}" y="${H - 8}" text-anchor="middle" class="sb-axis">${esc(`${axisName(xv, s.xView)} →`)}</text>`);
  parts.push(`<text x="${narrow ? 4 : m.l}" y="${m.t - 8}" class="sb-axis">${esc(`↑ ${axisName(yv, s.yView)}`)}</text>`);
  const f = fit(pts);
  if (f) {
    const xa = 0;
    const xb = ax.max;
    const clipY = (n: number) => Math.max(0, Math.min(ay.max, n));
    // Clip the fitted line to the plot so it never runs off the axes.
    let a = xa,
      b = xb;
    if (f.slope !== 0) {
      const xs = [(0 - f.intercept) / f.slope, (ay.max - f.intercept) / f.slope].sort((p, q) => p - q);
      a = Math.max(xa, xs[0]);
      b = Math.min(xb, xs[1]);
    }
    if (b > a)
      parts.push(
        `<line x1="${X(a)}" y1="${Y(clipY(f.intercept + f.slope * a))}" x2="${X(b)}" y2="${Y(clipY(f.intercept + f.slope * b))}" stroke="#B3C2BB" stroke-width="1.5" stroke-dasharray="6 5"/>`,
      );
  }
  const single = s.year !== 'all';
  const rank = order(ds, s, ds.cities);
  const keyTags: { x: number; y: number; text: string; colour: string; anchor: 'start' | 'end' }[] = [];
  for (const p of [...pts].sort((a, b) => rank.indexOf(a.place) - rank.indexOf(b.place))) {
    const c = colourOf(ds, s, p.place);
    const key = p.place === ds.subject || p.place === s.hl;
    const r = key ? 7 : 5.5;
    const tip = `${p.place}, ${p.year}: ${fmt(p.x, xv, s.xView)} ${unitLabel(xv, s.xView)}; ${fmt(p.y, yv, s.yView)} ${unitLabel(yv, s.yView)}`;
    parts.push(
      `<circle class="sb-pt" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${r}" fill="${c}" fill-opacity="${key ? 1 : 0.75}" stroke="#10282B" stroke-width="1.5" data-tip="${esc(tip)}"><title>${esc(tip)}</title></circle>`,
    );
    const latest = Math.max(...pts.filter((q) => q.place === p.place).map((q) => q.year));
    if ((single && (!narrow || key)) || (key && p.year === latest)) {
      const lab = single ? p.place : `${p.place} ’${String(p.year).slice(2)}`;
      const right = X(p.x) < W - m.r - 80;
      const tx = X(p.x) + (right ? 12 : -12);
      if (key) keyTags.push({ x: tx, y: Y(p.y) + 5, text: lab, colour: c, anchor: right ? 'start' : 'end' });
      else parts.push(tag(tx, Y(p.y) + 4, lab, '#B3C2BB', false, right ? 'start' : 'end'));
    }
  }
  // Keep the two key tags from overlapping each other.
  if (keyTags.length === 2) {
    const [a, b] = keyTags;
    if (Math.abs(a.y - b.y) < 24 && Math.abs(a.x - b.x) < Math.max(tagW(a.text), tagW(b.text))) {
      const mid = (a.y + b.y) / 2;
      const [hi, lo] = a.y <= b.y ? [a, b] : [b, a];
      hi.y = mid - 12;
      lo.y = mid + 12;
    }
  }
  for (const t of keyTags) parts.push(tag(t.x, t.y, t.text, t.colour, true, t.anchor));
  const label = `Scatter plot: ${yv.name} against ${xv.name}, ${single ? s.year : 'all years'}, ${pts.length} points.`;
  return `<svg class="sb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join('')}</svg>`;
}

const pctOrPts = (v: Variable, view: ViewId, from: number | null, to: number | null) => {
  if (from == null || to == null) return { big: '–', small: '' };
  if (view === 'share') return { big: `${signed(to - from, 1)} pts`, small: `${fmt(from, v, view)} → ${fmt(to, v, view)}` };
  if (view === 'lq') return { big: signed(to - from, 2), small: `LQ ${fmt(from, v, view)} → ${fmt(to, v, view)}` };
  const pct = ((to - from) / Math.abs(from)) * 100;
  const abs = to - from;
  return { big: `${signed(pct, 0)}%`, small: `${abs >= 0 ? '+' : '−'}${fmt(Math.abs(abs), v, view)} ${view === 'per' ? '' : v.unit === '$M CAD' ? '' : v.unit}`.trim() };
};

export function resultsHtml(ds: Dataset, s: State, base: string): string {
  const subj = ds.subject;
  const out: string[] = [];
  const yv = getVar(ds, s.y);
  if (s.mode === 'compare') {
    const xv = getVar(ds, s.x);
    const pts = points(ds, s);
    const f = fit(pts);
    out.push(`<p class="k">CORRELATION · ${esc(s.year === 'all' ? 'ALL YEARS' : s.year)}</p>`);
    if (f) {
      out.push(
        `<p class="big">r = ${f.r.toFixed(2)}</p><p class="sub">${esc(strength(f.r))} · n = ${f.n} · r² = ${(f.r * f.r).toFixed(2)}</p>`,
      );
      const sp = pts.filter((p) => p.place === subj);
      if (sp.length) {
        const res = sp.reduce((a, p) => a + (p.y - (f.intercept + f.slope * p.x)), 0) / sp.length;
        const rel = Math.abs(res) / (Math.abs(sp.reduce((a, p) => a + p.y, 0) / sp.length) || 1);
        const where = rel < 0.05 ? 'sits close to the line' : res > 0 ? 'sits above the line' : 'sits below the line';
        const meaning =
          rel < 0.05
            ? `its ${yv.short} is about what its ${xv.short} predicts`
            : res > 0
              ? `more ${yv.short} than its ${xv.short} predicts`
              : `fewer ${yv.short} than its ${xv.short} predicts`;
        out.push(`<p class="line"><i style="background:${COLOURS.subject}"></i><span><b>${subj}</b> ${where}: ${esc(meaning)}.</span></p>`);
      }
    } else out.push(`<p class="big">–</p><p class="sub">Not enough points to fit a line.</p>`);
  } else if (s.mode === 'rank') {
    const list = changes(ds, yv, s.yView, s.from, s.to);
    const rp = rankOf(list, subj, 'pct');
    const ra = rankOf(list, subj, 'abs');
    const me = list.find((c) => c.place === subj);
    const n = list.filter((c) => c.pct != null).length;
    out.push(`<p class="k">${esc(subj.toUpperCase())} · ${s.from} → ${s.to}</p>`);
    out.push(`<p class="big">${rp ? ordinal(rp) : '–'} <span>of ${n}</span></p><p class="sub">on % change · ${ra ? ordinal(ra) : '–'} on amount added</p>`);
    if (me) {
      const c = pctOrPts(yv, s.yView, me.from, me.to);
      out.push(`<p class="line mono">${esc(c.big)} · ${esc(c.small)}</p>`);
    }
    const starts = rankAcrossStarts(ds, yv, s.yView, s.to, s.rankBy);
    if (starts.length > 1) {
      const lo = Math.min(...starts.map((x) => x.rank));
      const hi = Math.max(...starts.map((x) => x.rank));
      out.push(
        `<div class="starts"><p class="k">WHAT IF THE START YEAR CHANGES?</p><div class="dots">${starts
          .map(
            (x) =>
              `<span class="${x.from === s.from ? 'on' : ''}" title="${x.from}: ${ordinal(x.rank)}"><b class="mono">${ordinal(x.rank)}</b><small class="mono">${x.from}</small></span>`,
          )
          .join('')}</div><p class="sub">${
          lo === hi
            ? `${subj} ranks ${ordinal(lo)} whatever the start year. The answer is robust to this choice.`
            : `${subj} ranks anywhere from ${ordinal(lo)} to ${ordinal(hi)} depending on the start year. The window changes the answer.`
        }</p></div>`,
      );
    }
  } else {
    const list = changes(ds, yv, s.yView === 'index' ? 'raw' : s.yView, s.from, s.to);
    const me = list.find((c) => c.place === subj);
    const level = value(ds, yv, s.yView, subj, s.to, s.from);
    const levels = ds.cities
      .map((p) => ({ p, n: value(ds, yv, s.yView, p, s.to, s.from) }))
      .filter((x) => x.n != null)
      .sort((a, b) => (b.n as number) - (a.n as number));
    const lr = levels.findIndex((x) => x.p === subj) + 1;
    out.push(`<p class="k">${esc(subj.toUpperCase())} · ${s.to}</p>`);
    out.push(`<p class="big">${fmt(level, yv, s.yView)}</p><p class="sub">${esc(unitLabel(yv, s.yView, s.from))} · ${lr ? ordinal(lr) : '–'} of ${levels.length}</p>`);
    if (me) {
      const c = pctOrPts(yv, s.yView === 'index' ? 'raw' : s.yView, me.from, me.to);
      out.push(`<p class="line mono">${s.from} → ${s.to}: ${esc(c.big)}${c.small ? ` · ${esc(c.small)}` : ''}</p>`);
    }
  }

  const cs = checks(ds, s);
  out.push(
    `<div class="checks"><p class="k">CHECKS</p><ul>${cs
      .map(
        (c) =>
          `<li class="${c.level}"><b>${esc(c.title)}</b><span>${esc(c.text)}${c.link ? ` <a href="${base}${c.link}">Try the lesson</a>` : ''}</span></li>`,
      )
      .join('')}</ul></div>`,
  );
  return out.join('');
}

export function sourcesHtml(ds: Dataset, s: State): string {
  const ids = [s.y, ...(s.mode === 'compare' ? [s.x] : [])];
  const extra = new Set<string>();
  const views: Record<string, ViewId> = { [s.y]: s.yView, [s.x]: s.xView };
  for (const id of ids) {
    const v = getVar(ds, id);
    const view = views[id];
    if (view === 'per') extra.add('population');
    if ((view === 'share' || view === 'lq') && v.share) extra.add(v.share === 'jobs' ? 'employment' : 'all_businesses');
  }
  const all = [...new Set([...ids, ...extra])].map((id) => getVar(ds, id));
  return all
    .map(
      (v) =>
        `<article><div class="hd"><h3>${esc(v.name)}</h3>${ratingTag(v.rating, v.seriesCaution)}</div><p>${esc(v.note)}</p><p class="src mono">${esc(v.source)} · ${v.years[0]}–${v.years[1]} · ${v.geo === 'cma' ? 'metro area (CMA)' : 'city limits'}</p></article>`,
    )
    .join('');
}

export function ratingTag(r: number | null, caution = false): string {
  if (r == null) return `<span class="rt none mono">not scored</span>`;
  const cls = r >= 4 && !caution ? 'ok' : r >= 3 ? 'care' : 'warn';
  const tip = caution ? ' title="Use with care across years: StatCan advises against comparing these counts between years"' : '';
  return `<span class="rt ${cls} mono"${tip}>${r.toFixed(1)}/5${caution ? ' ⚠' : ''}</span>`;
}

// "How this number is made": the chain from source data to the answer, for the subject city,
// with live values at every step. Solid arrows are exact arithmetic; a dashed edge marks an estimate.
type Node = { kind: 'data' | 'estimate' | 'calc' | 'result'; title: string; value: string; note: string };

const SHORT_SRC: Record<string, string> = {
  tech_workers: 'Census + Labour Force Survey',
  engineers: 'Labour Force Survey',
  employment: 'Labour Force Survey',
  population: 'StatCan population estimates',
  tech_businesses: 'Canadian Business Counts',
  systems_design: 'Canadian Business Counts',
  all_businesses: 'Canadian Business Counts',
  vc_deals: 'CVCA year-end reports',
  vc_dollars: 'CVCA year-end reports',
};

function chain(ds: Dataset, v: Variable, view: ViewId, place: string, year: number, base: number): Node[] {
  const raw = v.values[place]?.[String(year)] ?? null;
  const est = v.censusYears && !v.censusYears.includes(year);
  const nodes: Node[] = [
    {
      kind: est ? 'estimate' : 'data',
      title: v.name,
      value: `${fmt(raw, v, 'raw')}${v.unit === '$M CAD' ? '' : ` ${v.unit}`}`,
      note: `${place}, ${year} · ${SHORT_SRC[v.id] ?? v.source} · ${v.rating == null ? 'not scored' : `${v.rating.toFixed(1)}/5`}${
        est ? ' · survey estimate scaled to the Census' : v.censusYears ? ' · exact Census count' : ''
      }`,
    },
  ];
  const out = value(ds, v, view, place, year, base);
  if (view === 'per') {
    const pop = getVar(ds, 'population').values[place]?.[String(year)] ?? null;
    nodes.push({
      kind: 'calc',
      title: `÷ population × ${v.perScale === 1000 ? '1,000' : '100,000'}`,
      value: fmt(out, v, view),
      note: `${fmt(pop, v, 'raw')} residents (metro)${v.geo === 'municipal' ? ' · city-limits count ÷ metro population' : ''}`,
    });
  } else if (view === 'share' || view === 'lq') {
    const dId = v.share === 'jobs' ? 'employment' : 'all_businesses';
    const d = getVar(ds, dId);
    const dv = d.values[place]?.[String(year)] ?? null;
    const share = value(ds, v, 'share', place, year);
    nodes.push({
      kind: 'calc',
      title: `÷ ${d.name.toLowerCase()} × 100`,
      value: fmt(share, v, 'share'),
      note: `${fmt(dv, d, 'raw')} ${d.unit} · ${SHORT_SRC[dId]}`,
    });
    if (view === 'lq') {
      const c = value(ds, v, 'share', 'Canada', year);
      nodes.push({ kind: 'calc', title: '÷ Canada’s share', value: fmt(out, v, 'lq'), note: `Canada: ${fmt(c, v, 'share')} · above 1 = more concentrated` });
    }
  } else if (view === 'index') {
    const b = v.values[place]?.[String(base)] ?? null;
    nodes.push({ kind: 'calc', title: `÷ ${base} value × 100`, value: fmt(out, v, view), note: `${base}: ${fmt(b, v, 'raw')} ${v.unit}` });
  } else {
    nodes.push({ kind: 'calc', title: 'No size adjustment', value: fmt(out, v, view), note: 'Raw counts favour big cities' });
  }
  return nodes;
}

export function pipelineHtml(ds: Dataset, s: State): string {
  const subj = ds.subject;
  const yv = getVar(ds, s.y);
  let rows: Node[][] = [];
  let tail: Node[] = [];
  if (s.mode === 'compare') {
    const xv = getVar(ds, s.x);
    const pts = points(ds, s);
    const yr = s.year === 'all' ? Math.max(...pts.filter((p) => p.place === subj).map((p) => p.year), 0) : Number(s.year);
    rows = [chain(ds, yv, s.yView, subj, yr, s.from), chain(ds, xv, s.xView, subj, yr, s.from)];
    const f = fit(pts);
    tail = [
      { kind: 'calc', title: `Repeat for ${ds.cities.length} metros${s.year === 'all' ? ', every year' : ''}`, value: `n = ${pts.length}`, note: 'one dot per city-year' },
      { kind: 'calc', title: 'Least-squares line', value: f ? `r = ${f.r.toFixed(2)}` : '–', note: f ? `${strength(f.r)} · r² = ${(f.r * f.r).toFixed(2)}` : 'too few points' },
    ];
  } else {
    const view = s.yView;
    const base = chain(ds, yv, view === 'index' ? 'raw' : view, subj, s.to, s.from);
    if (view === 'index') base.splice(1, 1, ...chain(ds, yv, 'index', subj, s.to, s.from).slice(1));
    rows = [base];
    const list = changes(ds, yv, view === 'index' ? 'raw' : view, s.from, s.to);
    const me = list.find((c) => c.place === subj);
    const c = pctOrPts(yv, view === 'index' ? 'raw' : view, me?.from ?? null, me?.to ?? null);
    tail = [{ kind: 'calc', title: `Change ${s.from} → ${s.to}`, value: c.big, note: `${fmt(me?.from ?? null, yv, view === 'index' ? 'raw' : view)} → ${fmt(me?.to ?? null, yv, view === 'index' ? 'raw' : view)}` }];
    if (s.mode === 'rank') {
      const r = rankOf(list, subj, s.rankBy);
      const n = list.filter((x) => x[s.rankBy] != null).length;
      tail.push({ kind: 'calc', title: `Repeat for ${n} metros, sort`, value: r ? `${ordinal(r)} of ${n}` : '–', note: `by ${s.rankBy === 'pct' ? '% change' : 'amount added'}` });
    }
  }
  const node = (n: Node, last = false) =>
    `<li class="pn ${n.kind}${last ? ' result' : ''}"><span class="pt">${esc(n.title)}</span><span class="pv mono">${esc(n.value)}</span><span class="pnote">${esc(n.note)}</span></li>`;
  const rowHtml = (r: Node[], label?: string) =>
    `<ol class="prow">${label ? `<li class="plab mono">${esc(label)}</li>` : ''}${r.map((n) => node(n)).join('')}</ol>`;
  const inputs =
    rows.length === 2
      ? `<div class="pins">${rowHtml(rows[0], 'Y')}${rowHtml(rows[1], 'X')}</div>`
      : `<div class="pins">${rowHtml(rows[0])}</div>`;
  const t = tail.map((n, i) => node(n, i === tail.length - 1)).join('');
  return (
    `<div class="pipe-flow">${inputs}<ol class="prow tail">${t}</ol></div>` +
    `<p class="pleg"><span><i class="data"></i>measured data</span><span><i class="estimate"></i>estimate</span><span><i class="calc"></i>calculation</span><span><i class="result"></i>answer</span><span>dashed border = survey estimate, not an exact count</span></p>`
  );
}
