import type { ProfilePage, WithContext } from 'schema-dts';
import contacts from '@/data/contacts.json';
import profile from '@/data/profile.json';
import projects from '@/data/projects.json';
import hobbyProjects from '@/data/hobby-projects.json';
import techs from '@/data/techs.json';
import awards from '@/data/awards.json';
import languages from '@/data/languages.json';
import SiteNav from '@/components/ai/site-nav';
import IntroHero from '@/components/ai/intro-hero';
import SelectedWork, { type WorkItem } from '@/components/ai/selected-work';
import { fill } from '@/components/ai/rich-text';
import copy from '@/data/ai-page.json';
import Journey from '@/components/ai/journey';
import Awards from '@/components/ai/awards';
import Stats from '@/components/ai/stats';
import Contact from '@/components/ai/contact';
import FloatingContact from '@/components/ai/floating-contact';

const SINCE = copy.since;
const SITE = copy.siteUrl;
const YEARS = new Date().getFullYear() - SINCE;

const jsonLd: WithContext<ProfilePage> = {
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  url: `${SITE}/ai`,
  name: copy.seo.pageName,
  description: fill(copy.seo.pageDescription, { years: YEARS }),
  inLanguage: 'en',
  isPartOf: { '@type': 'WebSite', name: copy.seo.siteName, url: SITE },
  mainEntity: {
    '@type': 'Person',
    '@id': `${SITE}/#person`,
    name: profile.fullName,
    alternateName: 'maxchu92',
    url: SITE,
    image: `${SITE}/images/profile_pic.jpg`,
    jobTitle: profile.position,
    worksFor: { '@type': 'Organization', name: profile.company },
    disambiguatingDescription: `Malaysian ${profile.position}`,
    description: profile.shortDescription,
    birthDate: profile.birthDate,
    nationality: 'Malaysian',
    knowsLanguage: languages,
    knowsAbout: copy.seo.knowsAbout,
    award: awards.map((a) => `${a.position}, ${a.event}`),
    sameAs: contacts
      .filter((c) => ['linkedin', 'github', 'instagram', 'facebook'].includes(c.key))
      .map((c) => c.url),
  },
};

const techNames = techs as Record<string, { name: string }>;

/** "Present" sorts after every real year. */
const yearOf = (y: string) => (y === 'Present' ? Infinity : Number(y));

type Project = (typeof projects)[number] | (typeof hobbyProjects)[number];

const toWork = (list: Project[]): WorkItem[] =>
  [...list]
    .sort((a, b) => yearOf(b.yearTo) - yearOf(a.yearTo) || yearOf(b.yearFrom) - yearOf(a.yearFrom))
    .map((p) => ({
      key: p.key,
      name: p.name,
      description: p.description,
      years: p.yearFrom === p.yearTo ? p.yearFrom : `${p.yearFrom}–${p.yearTo}`,
      kind: p.type,
      preview: p.preview,
      stack: p.techUsed
        .filter((t) => !copy.work.labels.stackExclude.includes(t))
        .slice(0, copy.work.labels.stackCount)
        .map((t) => techNames[t]?.name ?? t),
      appStore: p.iOSAppStoreUrl || undefined,
      playStore: p.androidPlayStoreUrl || undefined,
      web: p.webUrl || undefined,
    }));

const corporateWork = toWork(projects);
const hobbyWork = toWork(hobbyProjects);
const projectCount = projects.length + hobbyProjects.length;

export default function AiPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SiteNav />
      <main>
        <IntroHero projectCount={projectCount} since={SINCE} years={YEARS} />
        <SelectedWork items={corporateWork} section={copy.work.corporate} />
        <SelectedWork items={hobbyWork} section={copy.work.hobby} />
        <Journey />
        <Awards />
        <Stats years={YEARS} since={SINCE} projects={projectCount} awards={awards.length} languages={languages} />
      </main>
      <Contact />
      <FloatingContact />
    </>
  );
}
