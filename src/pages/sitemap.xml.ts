// Every page search engines should index: the menu pages, studies and builds.
// Placeholders, the style guide and the 404 page are left out.
import type { APIRoute } from 'astro';
import { NAV } from '../site.config';
import { allBuilds } from '../lib/builds';
import { allStudies } from '../lib/studies';
import { questionsFor } from '../lib/questions';
import { url } from '../lib/url';

export const GET: APIRoute = async ({ site }) => {
  const studies = (await allStudies()).filter((s) => !s.data.placeholder);
  const builds = (await allBuilds()).filter((b) => !b.data.placeholder);
  const questions = (
    await Promise.all(studies.map(async (s) => (await questionsFor(s)).map((q) => ({ path: `studies/${s.id}/${q.id}/`, date: q.data.updated ?? q.data.published }))))
  ).flat();
  const pages: { path: string; date?: Date }[] = [
    { path: '' },
    ...NAV.map((n) => ({ path: n.href })),
    ...studies.map((s) => ({ path: `studies/${s.id}/`, date: s.data.updated ?? s.data.published })),
    ...questions,
    ...builds.map((b) => ({ path: `builds/${b.id}/`, date: b.data.updated })),
  ];
  const rows = pages.map(
    (p) =>
      `  <url><loc>${new URL(url(p.path), site).href}</loc>${p.date ? `<lastmod>${p.date.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`,
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
