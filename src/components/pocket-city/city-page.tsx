import type { Metadata } from 'next';
import Link from 'next/link';
import type { WebPage, WithContext } from 'schema-dts';
import copy from '@/data/pocket-city.json';

const SITE = 'https://maxchu92-portfolio.vercel.app';

export type CityId = keyof typeof copy.cities;

export function cityMetadata(id: CityId): Metadata {
  const { title, description, keywords } = copy.cities[id];
  const url = `/pocket-city/${id}`;
  return {
    title: { absolute: title },
    description,
    keywords,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: copy.siteName, locale: 'en_US', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/**
 * One Pocket City, full screen. The city itself is a self-contained HTML file built by the pocket-city skill
 * (pocket-city/ in the repo root). It is drawn on a canvas inside an iframe, so the page also says in words what it
 * shows, for screen readers and search engines.
 */
export default function CityPage({ id }: { id: CityId }) {
  const city = copy.cities[id];
  const jsonLd: WithContext<WebPage> = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url: `${SITE}/pocket-city/${id}`,
    name: city.heading,
    description: city.description,
    inLanguage: 'en',
    primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE}/pocket-city/${id}/opengraph-image.jpg` },
    isPartOf: { '@type': 'WebSite', name: copy.siteName, url: SITE },
    author: { '@type': 'Person', '@id': `${SITE}/#person`, name: copy.author, url: SITE },
    about: {
      '@type': 'Place',
      name: city.place,
      address: { '@type': 'PostalAddress', addressLocality: city.locality, addressCountry: city.country },
    },
  };
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="sr-only">
        <h1>{city.heading}</h1>
        <p>{city.description}</p>
        <nav aria-label={copy.linksLabel}>
          {(Object.keys(copy.cities) as CityId[])
            .filter((other) => other !== id)
            .map((other) => (
              <Link key={other} href={`/pocket-city/${other}`} tabIndex={-1} prefetch={false}>{copy.cities[other].heading}</Link>
            ))}
          <Link href="/ai" tabIndex={-1} prefetch={false}>{copy.portfolio}</Link>
          <Link href="/game" tabIndex={-1} prefetch={false}>{copy.game}</Link>
        </nav>
      </div>
      <iframe
        src={`/pocket-city/${city.file}`}
        title={city.heading}
        className="fixed inset-0 h-dvh w-screen border-0"
      />
    </main>
  );
}
