import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { MetadataRoute } from 'next';

const SITE = 'https://maxchu92-portfolio.vercel.app';

/** Pocket City pages, listed only when their built map is in this build (so the sitemap never points at a 404). */
const CITIES = [
  { path: '/pocket-city/shibuya', file: 'shibuya-center-gai.html' },
  { path: '/pocket-city/bukit-bintang', file: 'bukit-bintang.html' },
].filter((c) => existsSync(join(process.cwd(), 'public/pocket-city', c.file)));

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: `${SITE}/`, lastModified, changeFrequency: 'monthly', priority: 1 },
    { url: `${SITE}/ai`, lastModified, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE}/game`, lastModified, changeFrequency: 'monthly', priority: 0.7 },
    ...CITIES.map((c) => ({ url: `${SITE}${c.path}`, lastModified, changeFrequency: 'monthly' as const, priority: 0.6 })),
  ];
}
