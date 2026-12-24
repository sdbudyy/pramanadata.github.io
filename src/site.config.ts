// One place for site-wide facts. Nothing private goes in here: this file is public.
export const SITE = {
  name: 'Pramana',
  legalName: 'Pramana Data',
  author: 'Shaurya Dave',
  authorUrl: 'https://shauryadave.com/',
  city: 'Calgary, AB',
  tagline: 'Truth comes out of Data.',
  searchTitle: 'Data Studies on Calgary, Alberta and Canada', // homepage title in search results
  description:
    'Neutral, transparent data studies on Calgary, Alberta and Canada, with every source, method and limitation shown.',
  // Google Analytics measurement ID. Public by design: it ships in every page.
  // Visits are only counted on analyticsHost, so local and preview builds stay out.
  analyticsId: 'G-RCF0DYRNF9',
  analyticsHost: 'pramanadata.ca',
  // Proves site ownership to Google Search Console. Public by design; keep it, or access is lost.
  googleVerification: '3Bm4y75Sw72UvFyYhznFhFxRqGWhMpIqwOxhSYUe0Ms',
  xHandle: 'pramanadata',
  githubUrl: 'https://github.com/sdbudyy',
  linkedinUrl: 'https://www.linkedin.com/in/shaurya-dave-564432205/',
  get xUrl() {
    return `https://x.com/${this.xHandle}`;
  },
};

export type NavItem = { label: string; href: string; soon?: boolean };

export const NAV: NavItem[] = [
  { label: 'Studies', href: 'studies/' },
  { label: 'Builds', href: 'builds/' },
  { label: 'Learn', href: 'learn/' },
  { label: 'Sandbox', href: 'sandbox/' },
  { label: 'About', href: 'about/' },
];
