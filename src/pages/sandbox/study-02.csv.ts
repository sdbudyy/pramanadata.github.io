// "Download all data" for the Sandbox: the same JSON the page charts, as one long CSV.
import type { APIRoute } from 'astro';
import raw from '../../data/sandbox-study-02.json';
import type { Dataset } from '../../lib/sandbox';

const cell = (v: string | number | null) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const GET: APIRoute = () => {
  const ds = raw as unknown as Dataset;
  const rows: (string | number | null)[][] = [
    ['library', 'variable', 'place', 'year', 'value', 'unit', 'geography', 'data_type', 'source', 'rating_of_5'],
  ];
  for (const v of ds.variables)
    for (const [place, byYear] of Object.entries(v.values))
      for (const [year, value] of Object.entries(byYear)) {
        const type = v.censusYears ? (v.censusYears.includes(Number(year)) ? 'census' : 'survey_benchmarked') : '';
        rows.push([v.library, v.id, place, year, value, v.unit, v.geo === 'cma' ? 'CMA' : 'municipality', type, v.source, v.rating]);
      }
  const body = rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
};
