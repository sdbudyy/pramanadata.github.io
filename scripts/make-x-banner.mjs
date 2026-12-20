// Draws the brand cards with the motto "Truth comes out of Data.":
//   design/brand/x-banner-1500x500.png  X (Twitter) profile banner
//   public/og-default.png               1200×630 link preview (texts, X, LinkedIn)
// Run: node scripts/make-x-banner.mjs
// Type only: logo, name, motto. On the banner the text sits centred and slightly
// high, so X's round profile photo (bottom-left) never covers it.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const require = createRequire(import.meta.url);
const font = (pkg, file) => readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`));
const fonts = [
  { name: 'Plex Mono', data: font('ibm-plex-mono', 'ibm-plex-mono-latin-600-normal.woff'), weight: 600, style: 'normal' },
  { name: 'Plex Mono', data: font('ibm-plex-mono', 'ibm-plex-mono-latin-700-normal.woff'), weight: 700, style: 'normal' },
];
const C = { bg: '#10282B', grid: '#ECE6D60F', text: '#ECE6D6', accent: '#FF7A3D' };
const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const el = (type, style, children, props = {}) => ({ type, props: { style, children, ...props } });

// Petrol with the site's 40 px grid.
function background(W, H) {
  let grid = '';
  for (let x = 0; x <= W; x += 40) grid += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${C.grid}" stroke-width="1"/>`;
  for (let y = 0; y <= H; y += 40) grid += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${C.grid}" stroke-width="1"/>`;
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${C.bg}"/>${grid}</svg>`);
}
const mark = uri(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><ellipse cx="60" cy="60" rx="50" ry="26" transform="rotate(-35 60 60)" fill="none" stroke="${C.text}" stroke-width="8"/><circle cx="60" cy="60" r="11" fill="${C.text}"/></svg>`,
);

// s = scale, so both cards share one layout. lines = the motto, one string per line.
function card({ W, H, s, lines, lift, out }) {
  const motto = lines.map((line, i) => {
    const last = i === lines.length - 1;
    const parts = last ? [line.replace(/ Data\.$/, '\u00a0'), el('span', { color: C.accent }, 'Data'), '.'] : [line];
    return el('div', { display: 'flex' }, parts);
  });
  const tree = el('div', { width: W, height: H, display: 'flex', position: 'relative' }, [
    el('img', { position: 'absolute', left: 0, top: 0, width: W, height: H }, undefined, { src: background(W, H), width: W, height: H }),
    el(
      'div',
      { position: 'absolute', left: 0, top: 0, width: W, height: H - lift, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 26 * s },
      [
        el('div', { display: 'flex', alignItems: 'center', gap: 14 * s }, [
          el('img', { width: 40 * s, height: 40 * s }, undefined, { src: mark, width: 40 * s, height: 40 * s }),
          el('span', { fontFamily: 'Plex Mono', fontWeight: 600, fontSize: 32 * s, color: C.text }, 'Pramana'),
        ]),
        el(
          'div',
          { display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: 'Plex Mono', fontWeight: 700, fontSize: 76 * s, lineHeight: 1.1, letterSpacing: -1, color: C.text },
          motto,
        ),
      ],
    ),
  ]);
  return satori(tree, { width: W, height: H, fonts }).then((svg) => {
    writeFileSync(out, new Resvg(svg).render().asPng());
    console.log(`wrote ${out}`);
  });
}

await card({ W: 1500, H: 500, s: 1, lines: ['Truth comes out of Data.'], lift: 60, out: 'design/brand/x-banner-1500x500.png' });
// Link previews are shown small on phones, so the motto goes on two larger lines.
await card({ W: 1200, H: 630, s: 1.3, lines: ['Truth comes', 'out of Data.'], lift: 0, out: 'public/og-default.png' });
