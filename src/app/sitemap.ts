import type { MetadataRoute } from 'next';

const SITE = 'https://maxchu92-portfolio.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: `${SITE}/`, lastModified, changeFrequency: 'monthly', priority: 1 },
    { url: `${SITE}/ai`, lastModified, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE}/game`, lastModified, changeFrequency: 'monthly', priority: 0.7 },
  ];
}
