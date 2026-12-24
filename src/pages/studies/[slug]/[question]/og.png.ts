// The link-preview image for one question page: /studies/<slug>/<question>/og.png (1200×630).
import type { APIRoute } from 'astro';
import { questionOgPng } from '../../../../lib/og';
import { questionsFor, type Question } from '../../../../lib/questions';
import { allStudies, type Study } from '../../../../lib/studies';

export async function getStaticPaths() {
  const pages = await Promise.all(
    (await allStudies()).map(async (study) =>
      (await questionsFor(study)).map((q) => ({ params: { slug: study.id, question: q.id }, props: { q, study } })),
    ),
  );
  return pages.flat();
}

export const GET: APIRoute = async ({ props, site }) => {
  const { q, study } = props as { q: Question; study: Study };
  const host = (site?.host ?? '') + import.meta.env.BASE_URL.replace(/\/$/, '');
  const png = await questionOgPng(q, study, host);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
