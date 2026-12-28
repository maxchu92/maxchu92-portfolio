import Link from 'next/link';
import type { VideoGame, WithContext } from 'schema-dts';
import { archivo } from '@/fonts';
import GameLoader from '@/components/game/game-loader';
import { fill } from '@/components/ai/rich-text';
import copy from '@/data/game-page.json';
import projects from '@/data/projects.json';
import hobbyProjects from '@/data/hobby-projects.json';
import { SITE, person } from '@/lib/seo';

const description = fill(copy.seo.description, { projects: projects.length + hobbyProjects.length });

const jsonLd: WithContext<VideoGame> = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: copy.seo.heading,
  url: `${SITE}/game`,
  description,
  image: `${SITE}/game/opengraph-image`,
  inLanguage: 'en',
  gamePlatform: 'Web browser',
  applicationCategory: 'Game',
  operatingSystem: 'Any',
  playMode: 'https://schema.org/SinglePlayer',
  isAccessibleForFree: true,
  author: person,
  about: person,
};

export default function GamePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {/* the town is drawn on a canvas, so this says what the page is to screen readers and search engines */}
      <div className="sr-only">
        <h1>{copy.seo.heading}</h1>
        <p>{description}</p>
        <nav aria-label={copy.seo.linksLabel}>
          <Link href="/ai" tabIndex={-1} prefetch={false}>{copy.noWebgl.ai}</Link>
          <Link href="/" tabIndex={-1} prefetch={false}>{copy.noWebgl.classic}</Link>
        </nav>
      </div>
      {/* pass the real font-family name so canvas-drawn signs use the same typeface as the HUD */}
      <GameLoader font={archivo.style.fontFamily} />
    </>
  );
}
