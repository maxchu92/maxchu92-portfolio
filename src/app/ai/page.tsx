import type { ProfilePage, WithContext } from 'schema-dts';
import contacts from '@/data/contacts.json';
import profile from '@/data/profile.json';
import projects from '@/data/projects.json';
import techs from '@/data/techs.json';
import awards from '@/data/awards.json';
import languages from '@/data/languages.json';
import SiteNav from '@/components/ai/site-nav';
import IntroHero from '@/components/ai/intro-hero';
import SelectedWork, { type WorkItem } from '@/components/ai/selected-work';
import Journey from '@/components/ai/journey';
import Awards from '@/components/ai/awards';
import Stats from '@/components/ai/stats';
import Contact from '@/components/ai/contact';

const SINCE = 2014;

const SITE = 'https://maxchu92-portfolio.vercel.app';

const jsonLd: WithContext<ProfilePage> = {
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  url: `${SITE}/ai`,
  name: 'Max Chu - AI-first Portfolio',
  description:
    'Max Chu, CTO at FatHopes Energy: 12 years shipping web and mobile products by hand, now building AI-native products.',
  inLanguage: 'en',
  isPartOf: { '@type': 'WebSite', name: 'Max Chu Portfolio', url: SITE },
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
    knowsAbout: [
      'Artificial intelligence',
      'AI agents',
      'AI copilots',
      'AI automation',
      'AI product development',
      'Technology leadership',
      'Research and development',
      'Software architecture',
      'Next.js',
      'React',
      'Flutter',
      '.NET MAUI',
      'ASP.NET Core',
      'Microsoft SQL Server',
    ],
    award: awards.map((a) => `${a.position}, ${a.event}`),
    sameAs: contacts
      .filter((c) => ['linkedin', 'github', 'instagram', 'facebook'].includes(c.key))
      .map((c) => c.url),
  },
};

const techNames = techs as Record<string, { name: string }>;

function kindOf(p: (typeof projects)[number]) {
  const text = `${p.name} ${p.description}`.toLowerCase();
  const mobile = ['flutter', 'dotNetMaui', 'xamarinForms'].some((t) => p.techUsed.includes(t));
  if (p.iOSAppStoreUrl || p.androidPlayStoreUrl || mobile || /\bapp\b/.test(text)) return 'Mobile app';
  if (text.includes('kiosk') || /\bpos\b/.test(text) || text.includes('register')) return 'Retail system';
  if (text.includes('web') || text.includes('ecommerce') || text.includes('e-commerce') || text.includes('portal'))
    return 'Web';
  return 'System';
}

const work: WorkItem[] = [...projects]
  .sort((a, b) => Number(b.yearTo) - Number(a.yearTo) || Number(b.yearFrom) - Number(a.yearFrom))
  .map((p) => ({
    key: p.key,
    name: p.name,
    description: p.description,
    years: p.yearFrom === p.yearTo ? p.yearFrom : `${p.yearFrom}–${p.yearTo}`,
    kind: kindOf(p),
    preview: p.preview,
    stack: p.techUsed
      .filter((t) => t !== 'adobeXd' && t !== 'redgateToolbelt')
      .slice(0, 4)
      .map((t) => techNames[t]?.name ?? t),
    appStore: p.iOSAppStoreUrl || undefined,
    playStore: p.androidPlayStoreUrl || undefined,
  }));

export default function AiPage() {
  const years = new Date().getFullYear() - SINCE;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SiteNav />
      <main>
        <IntroHero projectCount={projects.length} since={SINCE} />
        <SelectedWork items={work} />
        <Journey />
        <Awards />
        <Stats years={years} projects={projects.length} awards={awards.length} languages={languages} />
      </main>
      <Contact />
    </>
  );
}
