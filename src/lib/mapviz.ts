// Interactive bubble map of Canada. Returns SVG markup as strings, so the same code
// draws the map at build time and redraws it in the browser when the reader switches
// measure or picks a city. Orange is reserved for the study's subject city.
import { MAP_W, MAP_H, PROVINCES, project } from './canada-map';

export type MapMetric = { id: string; label: string; short?: string; unit: string; note?: string };
export type MapCity = {
  name: string;
  lon: number;
  lat: number;
  label: [number, number]; // label position, in map pixels
  values: Record<string, number>;
  stats: { label: string; value: string }[];
};
export type MapData = {
  caption: string;
  subject: string; // the city drawn in orange
  metrics: MapMetric[];
  cities: MapCity[];
  source: string;
};

const MONO = 'IBM Plex Mono, monospace';
const C = { accent: '#FF7A3D', second: '#9CD3F0', land: '#173538', edge: '#2F5659', text: '#ECE6D6', muted: '#8FA6A0', bg: '#10282B' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = (n: number) => (Math.round(n * 10) / 10).toString();
export const VIEW_H = MAP_H + 40; // room under the map for labels

export const fmtValue = (v: number, unit: string) =>
  `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-CA')}${unit}`;

/** The province shapes (drawn once). */
export function landSvg() {
  return PROVINCES.map(
    (p) => `<path d="${p.d}" fill="${C.land}" stroke="${C.edge}" stroke-width="1"><title>${esc(p.name)}</title></path>`,
  ).join('');
}

/** Bubbles, leader lines and labels for one measure. `sel` is the highlighted city. */
export function bubblesSvg(m: MapData, metricId: string, sel: string, mobile = false) {
  const metric = m.metrics.find((x) => x.id === metricId) ?? m.metrics[0];
  const vals = m.cities.map((c) => Math.abs(c.values[metric.id] ?? 0));
  const max = Math.max(...vals) || 1;
  const rMax = mobile ? 46 : 36;
  const fs = mobile ? 20 : 14;
  const parts: string[] = [];
  // Largest first, so small bubbles stay clickable on top.
  const order = [...m.cities].sort((a, b) => Math.abs(b.values[metric.id] ?? 0) - Math.abs(a.values[metric.id] ?? 0));
  for (const c of order) {
    const v = c.values[metric.id] ?? 0;
    const [x, y] = project(c.lon, c.lat);
    const r = Math.max(4, Math.sqrt(Math.abs(v) / max) * rMax);
    const subject = c.name === m.subject;
    const col = subject ? C.accent : C.second;
    const on = c.name === sel;
    const [lx, ly] = c.label;
    parts.push(
      `<g class="city" data-city="${esc(c.name)}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc(`${c.name}: ${metric.label} ${fmtValue(v, metric.unit)}`)}">`,
      `<line x1="${f(x)}" y1="${f(y)}" x2="${f(lx)}" y2="${f(ly - fs * 0.4)}" stroke="${C.muted}" stroke-width="1" stroke-dasharray="2 3"/>`,
      v < 0
        ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="${col}" stroke-width="2" stroke-dasharray="4 3"/>`
        : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${col}" fill-opacity="${subject ? 0.85 : 0.45}" stroke="${col}" stroke-width="${on ? 3 : 1.5}"/>`,
      `<circle cx="${f(x)}" cy="${f(y)}" r="${mobile ? 4 : 3}" fill="${C.text}"/>`,
      on ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r + 6)}" fill="none" stroke="${C.text}" stroke-width="1.5"/>` : '',
      `<text x="${f(lx)}" y="${f(ly)}" font-family="${MONO}" font-size="${fs}" fill="${subject ? C.accent : C.text}"${subject || on ? ' font-weight="700"' : ''}>${esc(c.name)}</text>`,
      `<text x="${f(lx)}" y="${f(ly + fs * 1.15)}" font-family="${MONO}" font-size="${fs * 0.9}" fill="${subject ? C.accent : C.muted}">${esc(fmtValue(v, metric.unit))}</text>`,
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(Math.max(r, 14))}" fill="transparent"/>`,
      `</g>`,
    );
  }
  return parts.join('');
}

export { MAP_W, MAP_H };
