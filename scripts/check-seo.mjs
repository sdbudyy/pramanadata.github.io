// Checks every built page for the search basics. Run after `npm run build`:
//   npm run check:seo
// Errors fail the check. Warnings are worth a look but don't.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const pages = readdirSync(DIST, { recursive: true })
  .filter((f) => f.endsWith('index.html'))
  .map((f) => {
    const html = readFileSync(join(DIST, f), 'utf8');
    return { path: '/' + f.replaceAll('\\', '/').replace(/index\.html$/, ''), html };
  })
  .filter((p) => !/<meta name="robots" content="noindex"/.test(p.html));

const decode = (s = '') => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const pick = (html, re) => decode(html.match(re)?.[1]);
const text = (s) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const SMALL = new Set('a an and are as at by does do for how in is it its many much of on or the this to vs what which who why with'.split(' '));
const words = (s) => new Set(s.toLowerCase().replace(/’/g, "'").match(/[a-z0-9']+/g)?.filter((w) => !SMALL.has(w)) ?? []);

const errors = [];
const warnings = [];
const seen = { title: new Map(), description: new Map() };
const sitemap = existsSync(join(DIST, 'sitemap.xml')) ? readFileSync(join(DIST, 'sitemap.xml'), 'utf8') : '';
const locs = new Set([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]));
const base = new URL(pick(pages.find((p) => p.path === '/').html, /rel="canonical" href="([^"]*)"/)).pathname;

for (const { path, html } of pages) {
  const err = (m) => errors.push(`${path}  ${m}`);
  const warn = (m) => warnings.push(`${path}  ${m}`);
  const title = pick(html, /<title>(.*?)<\/title>/);
  const description = pick(html, /name="description" content="([^"]*)"/);
  const canonical = pick(html, /rel="canonical" href="([^"]*)"/);
  const h1 = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));

  if (h1.length !== 1) err(`has ${h1.length} main headings (needs 1)`);
  if (new URL(canonical).pathname !== base + path.slice(1)) err(`canonical points to ${canonical}`);
  if (!locs.has(canonical)) err('is missing from the sitemap');
  for (const [kind, value] of Object.entries({ title, description })) {
    if (!value) err(`has no ${kind}`);
    else if (seen[kind].has(value)) err(`shares its ${kind} with ${seen[kind].get(value)}`);
    seen[kind].set(value, path);
  }
  const og = pick(html, /property="og:image" content="([^"]*)"/);
  if (!og || !existsSync(join(DIST, new URL(og).pathname.slice(base.length)))) err('link-preview image is missing');
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const dataset = JSON.parse(m[1])['@graph']?.find((x) => x['@type'] === 'Dataset');
      if (dataset && !dataset.license) err('dataset has no licence (set dataLicence in the study file)');
    } catch { err('structured data is not valid JSON'); }
  }
  const linked = pages.some((p) => p.path !== path && p.html.includes(`href="${base}${path.slice(1)}"`));
  if (!linked) err('no other page links to it');

  if (title?.length > 70) warn(`title is long (${title.length} characters) and may be cut off`);
  if (description?.length > 165) warn(`description is long (${description.length} characters)`);

  // Studies and question pages: title and main heading must be the same question,
  // and the page must link back up to its study.
  const [, slug, question] = path.match(/^\/studies\/([^/]+)\/(?:([^/]+)\/)?$/) ?? [];
  if (slug) {
    if (description?.length < 110) warn(`description is short (${description.length} characters)`);
    const inTitle = words(title.replace(/ · [^·]*$/, ''));
    const missing = [...inTitle].filter((w) => !words(h1[0] ?? '').has(w));
    if (missing.length) err(`title and main heading differ: "${missing.join(', ')}" is only in the title`);
    if (!/"@type":"Article"/.test(html)) err('has no Article structured data');
  }
  if (question && !html.includes(`href="${base}studies/${slug}/"`)) err('does not link back to its study');
}

for (const w of warnings) console.log('warning ', w);
for (const e of errors) console.log('ERROR   ', e);
console.log(`${pages.length} pages checked: ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
