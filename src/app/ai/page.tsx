import projects from '@/data/projects.json';
import hobbyProjects from '@/data/hobby-projects.json';
import techs from '@/data/techs.json';
import awards from '@/data/awards.json';
import experiences from '@/data/experiences.json';
import languages from '@/data/languages.json';
import SiteNav from '@/components/ai/site-nav';
import IntroHero from '@/components/ai/intro-hero';
import SelectedWork, { type WorkItem } from '@/components/ai/selected-work';
import { fill } from '@/components/ai/rich-text';
import copy from '@/data/ai-page.json';
import { profilePage } from '@/lib/seo';
import Journey from '@/components/ai/journey';
import Awards from '@/components/ai/awards';
import Stats from '@/components/ai/stats';
import Contact from '@/components/ai/contact';
import SmoothScroll from '@/components/ai/motion/smooth-scroll';
import ParticleField from '@/components/ai/motion/particle-field';
import Marquee from '@/components/ai/motion/marquee';
import FloatingContact from '@/components/ai/floating-contact';

const SINCE = copy.since;
const YEARS = new Date().getFullYear() - SINCE;

const jsonLd = profilePage('/ai', copy.seo.pageName, fill(copy.seo.pageDescription, { years: YEARS }));

const roleNames = experiences as Record<string, { name: string }>;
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
      roles: p.responsibilities.map((r) => roleNames[r]?.name ?? r),
      appStore: p.iOSAppStoreUrl || undefined,
      playStore: p.androidPlayStoreUrl || undefined,
      web: p.webUrl || undefined,
    }));

const corporateWork = toWork(projects);
/** projects still running (they sort first): these fly by in 3D, the finished ones wait behind a button */
const ongoing = projects.filter((p) => p.yearTo === 'Present').length;
/** the same projects stream past at the end of the hero, the first one last */
const flightScreens = corporateWork.slice(0, ongoing).map(({ key, preview }) => ({ key, preview })).reverse();
const hobbyWork = toWork(hobbyProjects);
const projectCount = projects.length + hobbyProjects.length;

export default function AiPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SmoothScroll />
      <ParticleField />
      <SiteNav />
      <main className="relative z-[1]">
        <IntroHero projectCount={projectCount} since={SINCE} years={YEARS} screens={flightScreens} />
        <SelectedWork items={corporateWork} section={copy.work.corporate} fly={ongoing} />
        <Marquee lines={copy.work.marquee} className="tone-light bg-paper py-10 text-ink" />
        <SelectedWork items={hobbyWork} section={copy.work.hobby} deck />
        <Journey />
        <Awards />
        <Stats years={YEARS} since={SINCE} projects={projectCount} awards={awards.length} languages={languages} />
      </main>
      <Contact />
      <FloatingContact />
    </>
  );
}
