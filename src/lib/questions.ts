// Question pages answer one search question from a published study's own data.
import { getCollection, type CollectionEntry } from 'astro:content';
import type { Study } from './studies';

export type Question = CollectionEntry<'questions'>;

const numbers = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, ''))));

/** Stops the build if a question page uses a number its study doesn't contain. */
function checkNumbers(q: Question, study: Study) {
  const d = q.data;
  // One value per line, so a list like [100, 145] isn't read as 100,145.
  const known = new Set(numbers(JSON.stringify(study.data, null, 1)));
  const text = [d.question, d.seoTitle ?? '', d.seoDescription, d.shareText, d.key.value, d.key.label, d.answer, d.caveat, ...(d.points ?? [])];
  if (d.chart && d.chart.type !== 'figure') text.push(d.chart.caption);
  const missing = numbers(text.join(' ')).filter((n) => !known.has(n));
  if (missing.length) throw new Error(`Question "${q.id}": ${[...new Set(missing)].join(', ')} not found in study "${study.id}".`);
}

/** A study's question pages, in order. */
export async function questionsFor(study: Study) {
  const list = (await getCollection('questions')).filter((q) => q.data.study === study.id);
  list.forEach((q) => checkNumbers(q, study));
  return list.sort((a, b) => a.data.order - b.data.order);
}

/** One city's figure as the study's map shows it, e.g. ("Calgary", "Core tech workers, 2025") → "49,800". */
export function cityStat(study: Study, city: string, label: string) {
  const value = study.data.map?.cities.find((c) => c.name === city)?.stats.find((s) => s.label === label)?.value;
  if (value === undefined) throw new Error(`No "${label}" for ${city} in study "${study.id}".`);
  return value;
}
