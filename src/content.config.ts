// Content collections. Each study is one YAML file in src/content/studies/.
// The file name (without .yaml) becomes the URL: /studies/<file-name>/.
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const num = z.number();

// One headline tile. `kind: headline` is the orange lead tile; `text` shows a word, not a number.
const tile = z.object({
  label: z.string(),
  value: z.string(),
  note: z.string(),
  kind: z.enum(['headline', 'number', 'text']).default('number'),
});

// A view of the main chart: two lines over the years, or a ranked bar list.
const lineView = z.object({
  type: z.literal('line'),
  id: z.string(),
  label: z.string(),
  short: z.string().optional(), // shorter tab label for phones
  a: z.array(num), // first series (orange, solid)
  b: z.array(num), // second series (light blue, dashed)
  yMin: num, // bottom of the axis (state it honestly; shown under the chart when not 0)
  yMax: num,
  yTicks: z.array(num),
  notes: z.array(z.string()).optional(), // one line per year, shown when that year is tapped
  others: z.array(z.object({ label: z.string(), color: z.string().optional(), values: z.array(num) })).optional(), // comparison lines, switched on from the legend
  census: z.array(z.number().int()).optional(), // year indexes that are exact Census counts (ringed markers)
});
const barView = z.object({
  type: z.literal('bars'),
  id: z.string(),
  label: z.string(),
  short: z.string().optional(),
  unit: z.string().default(''),
  bars: z.array(z.object({ label: z.string(), value: num })),
  caption: z.string().optional(),
  highlight: z.string().optional(), // the one bar drawn in orange (default: the largest)
});

const figure = z.object({
  caption: z.string(),
  type: z.enum(['hbars', 'vbars', 'pairs']),
  unit: z.string().default(''),
  // `value2` is used by `pairs` (second series, light blue).
  bars: z.array(z.object({ label: z.string(), value: num, value2: num.optional() })),
  series: z.tuple([z.string(), z.string()]).optional(), // legend for `pairs`
  highlight: z.string().optional(), // bar label to emphasise (pairs)
  signed: z.boolean().default(true), // `pairs`: show "+" on growth figures; false for plain levels
  wide: z.boolean().default(false), // full-width figure
  refLine: z.object({ value: num, label: z.string() }).optional(),
  source: z.string(),
});

const scores = z.object({
  authority: z.number().int().min(1).max(5),
  method: z.number().int().min(1).max(5),
  recency: z.number().int().min(1).max(5),
  fit: z.number().int().min(1).max(5),
  independence: z.number().int().min(1).max(5),
});

// Why other published figures differ. The only place for numbers from outside the study,
// so each needs a linked source. They are context, never evidence for the answer.
const elsewhere = z.object({ title: z.string(), text: z.string(), sources: z.array(z.object({ name: z.string(), url: z.string().url() })).min(1) });
const licence = z.object({ name: z.string(), url: z.string().url() });

const studies = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/studies' }),
  schema: z.object({
    number: z.number().int(),
    title: z.string(),
    seoTitle: z.string().optional(), // the question people would search for; used in <title> only
    seoDescription: z.string().optional(), // search-result summary, about 155 characters
    topic: z.string(),
    // `stories` studies have their own page in src/pages/studies/<slug>/ (one story per person)
    // instead of the standard template.
    layout: z.enum(['standard', 'stories']).default('standard'),
    elsewhere: elsewhere.optional(), // stories layout only
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    readMinutes: z.number().int(),
    // Placeholder studies carry SAMPLE DATA labels everywhere and are hidden from search engines.
    placeholder: z.boolean().default(false),
    answer: z.string(),
    bottomLine: z.string().optional(), // 2–3 sentence summary shown under the title (replaces the answer line there)
    shareText: z.string().optional(),
    tiles: z.array(tile).min(1).max(4),

    chart: z.object({
      caption: z.string(),
      years: z.array(z.string()),
      aLabel: z.string(),
      aShort: z.string(),
      bLabel: z.string(),
      bShort: z.string(),
      unit: z.string(), // e.g. "index, 2020 = 100"
      annotation: z.object({ index: z.number().int(), title: z.coerce.string(), text: z.string() }).optional(),
      // Shaded eras on every timeline chart, in years (fractions allowed, e.g. 2020.2 = March 2020).
      periods: z.array(z.object({ from: num, to: num, label: z.string() })).optional(),
      callout: z.object({ value: z.string(), label: z.string() }).optional(), // homepage chart label (default: the lead tile)
      views: z.array(z.discriminatedUnion('type', [lineView, barView])).min(1),
      source: z.string(),
      sourceShort: z.string().optional(),
    }),

    findings: z.array(z.string()).min(1),
    caveat: z.string(),
    figures: z.array(figure).default([]),

    // Supporting evidence shown near the end with a disclaimer (e.g. weaker data sources).
    supplement: z
      .object({
        kicker: z.string(),
        title: z.string(),
        disclaimer: z.string(),
        text: z.string().optional(),
        figures: z.array(figure).min(1),
      })
      .optional(),

    // Interactive map of Canada (optional): one bubble per metro, several measures.
    map: z
      .object({
        caption: z.string(),
        subject: z.string(),
        metrics: z.array(z.object({ id: z.string(), label: z.string(), short: z.string().optional(), unit: z.string(), note: z.string().optional() })).min(1),
        cities: z.array(
          z.object({
            name: z.string(),
            lon: num,
            lat: num,
            label: z.tuple([num, num]),
            values: z.record(z.string(), num),
            stats: z.array(z.object({ label: z.string(), value: z.string() })),
          }),
        ),
        source: z.string(),
      })
      .optional(),

    explorer: z
      .object({
        question: z.string(),
        years: z.array(z.number().int()),
        a: z.array(num),
        b: z.array(num),
        studyStart: z.number().int(),
        picks: z.array(z.number().int()),
        gapLabel: z.string(),
      })
      .optional(),

    // Licence of the clean CSV download, read by search engines. Every published study needs one.
    // Use a list when the download draws on more than one.
    dataLicence: z.union([licence, z.array(licence).min(1)]).optional(),
    datasets: z.array(
      z.object({
        name: z.string(),
        publisher: z.string(),
        years: z.string(),
        licence: z.string(),
        url: z.string().url(),
      }),
    ),
    steps: z.array(z.string()),
    assumptions: z.array(z.string()),

    sources: z.array(
      z.object({
        name: z.string(),
        publisher: z.string(),
        kind: z.string(),
        scores,
        note: z.string(),
      }),
    ),

    files: z
      .object({
        notebook: z.string().url().optional(),
        repo: z.string().url().optional(),
      })
      .default({}),

    revisions: z.array(z.object({ version: z.string(), date: z.coerce.date(), text: z.string() })),
  }),
});

// Question pages: one search question each, answered from a published study.
// The file name becomes the URL: /studies/<study>/<file-name>/. Charts and tables read
// the study's own data, and every number in the text must appear in the study
// (src/lib/questions.ts fails the build if one doesn't).
const questions = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/questions' }),
  schema: z.object({
    study: z.string(), // id (file name) of the parent study
    order: z.number().int(),
    question: z.string(), // the H1, and the <title> unless seoTitle shortens it (same question, never a different one)
    seoTitle: z.string().optional(),
    seoDescription: z.string(), // about 155 characters
    shareText: z.string(), // the post text; the question page's own link is added after it
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    key: z.object({ value: z.string(), label: z.string() }), // the big number beside the answer
    answer: z.string(),
    story: z.string().optional(), // stories studies: which person's page this is (a key in src/lib/housing/story.js)
    // Required for standard question pages; stories pages bring their own charts and chapters.
    chart: z.discriminatedUnion('type', [
      z.object({ type: z.literal('figure'), index: z.number().int() }), // a figure from the study
      z.object({ type: z.literal('cities'), stat: z.string(), caption: z.string(), source: z.string() }), // one map stat, ranked
      z.object({
        type: z.literal('compare'), // two cities side by side
        cities: z.tuple([z.string(), z.string()]),
        stats: z.array(z.string()),
        caption: z.string(),
        source: z.string(),
      }),
    ]).optional(),
    points: z.array(z.string()).min(2).max(5).optional(),
    elsewhere: elsewhere.optional(),
    caveat: z.string(),
  }).refine((q) => q.story || (q.chart && q.points), 'A question page needs a chart and points (or a story).'),
});

// Engineering builds. Each has a stage and a dated progress log (newest first).
const builds = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/builds' }),
  schema: z.object({
    name: z.string(),
    kind: z.string(), // e.g. "Arduino", "Data model"
    summary: z.string(),
    stage: z.enum(['idea', 'build', 'test', 'result']),
    updated: z.coerce.date(),
    placeholder: z.boolean().default(false),
    photoAlt: z.string().optional(),
    result: z.string().optional(), // the final finding, once stage is "result"
    log: z.array(z.object({ date: z.coerce.date(), text: z.string() })).min(1),
  }),
});

export const collections = { studies, questions, builds };
