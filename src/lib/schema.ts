// schema.org structured data for search engines. It only repeats facts that are
// visible on the page: never add ratings, claims or numbers here.
import type { Question } from './questions';
import type { Study } from './studies';
import { SITE } from '../site.config';
import { url } from './url';

const abs = (site: URL, path = '') => new URL(url(path), site).href;
const day = (d: Date) => d.toISOString().slice(0, 10);

const person = (site: URL) => ({
  '@type': 'Person',
  '@id': `${abs(site)}#author`,
  name: SITE.author,
  url: abs(site, 'about/'),
  sameAs: [SITE.authorUrl, SITE.linkedinUrl, SITE.githubUrl],
});
const publisher = (site: URL) => ({
  '@type': 'Organization',
  '@id': `${abs(site)}#publisher`,
  name: SITE.legalName,
  alternateName: SITE.name,
  url: abs(site),
  logo: abs(site, 'apple-touch-icon.png'),
  founder: { '@id': `${abs(site)}#author` },
  sameAs: [SITE.xUrl],
});

/** Homepage: who runs the site and what it is called. */
export const siteSchema = (site: URL) => [
  {
    '@type': 'WebSite',
    '@id': `${abs(site)}#website`,
    name: SITE.name,
    alternateName: [SITE.legalName, 'pramanadata.ca'],
    description: SITE.description,
    url: abs(site),
    inLanguage: 'en-CA',
    publisher: { '@id': `${abs(site)}#publisher` },
  },
  publisher(site),
  person(site),
];

/** A study: the article, its downloadable dataset, and where it sits on the site. */
export function studySchema(study: Study, site: URL) {
  const d = study.data;
  const page = abs(site, `studies/${study.id}/`);
  const headline = d.seoTitle ?? d.title;
  const summary = d.seoDescription ?? d.answer;
  const dates = { datePublished: day(d.published), dateModified: day(d.updated ?? d.published) };
  const by = { author: { '@id': `${abs(site)}#author` }, publisher: { '@id': `${abs(site)}#publisher` } };
  return [
    {
      '@type': 'Article',
      '@id': `${page}#article`,
      headline,
      alternativeHeadline: d.title,
      description: summary,
      image: abs(site, `studies/${study.id}/og.png`),
      mainEntityOfPage: page,
      articleSection: d.topic,
      inLanguage: 'en-CA',
      ...dates,
      ...by,
    },
    {
      '@type': 'Dataset',
      '@id': `${page}#dataset`,
      name: `${d.title}: ${d.chart.caption}`,
      description: `${summary} Clean data behind the main chart, ${d.chart.years[0]} to ${d.chart.years[d.chart.years.length - 1]}.`,
      url: page,
      temporalCoverage: `${d.chart.years[0]}/${d.chart.years[d.chart.years.length - 1]}`,
      isAccessibleForFree: true,
      ...(d.dataLicence && { license: [d.dataLicence].flat().map((l) => ({ '@type': 'CreativeWork', name: l.name, url: l.url })) }),
      isBasedOn: d.datasets.map((s) => s.url),
      distribution: { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: abs(site, `studies/${study.id}/data.csv`) },
      ...dates,
      creator: by.author,
      publisher: by.publisher,
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Studies', item: abs(site, 'studies/') },
        { '@type': 'ListItem', position: 2, name: headline, item: page },
      ],
    },
    publisher(site),
    person(site),
  ];
}

/** A question page: a short article that is part of its study. */
export function questionSchema(q: Question, study: Study, site: URL) {
  const d = q.data;
  const parent = abs(site, `studies/${study.id}/`);
  const page = abs(site, `studies/${study.id}/${q.id}/`);
  return [
    {
      '@type': 'Article',
      '@id': `${page}#article`,
      headline: d.question,
      description: d.seoDescription,
      image: abs(site, `studies/${study.id}/${q.id}/og.png`),
      mainEntityOfPage: page,
      articleSection: study.data.topic,
      inLanguage: 'en-CA',
      datePublished: day(d.published),
      dateModified: day(d.updated ?? d.published),
      isPartOf: { '@id': `${parent}#article` },
      author: { '@id': `${abs(site)}#author` },
      publisher: { '@id': `${abs(site)}#publisher` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Studies', item: abs(site, 'studies/') },
        { '@type': 'ListItem', position: 2, name: study.data.seoTitle ?? study.data.title, item: parent },
        { '@type': 'ListItem', position: 3, name: d.question, item: page },
      ],
    },
    publisher(site),
    person(site),
  ];
}
