import { ScrollArea } from '@/components/ui/scroll-area';
import AppHeader from '@/components/app-header';
import { AiifyButton } from '@/components/ai-transition';
import { BlueprintArrival } from '@/components/blueprint-transition';
import AppFooter from '@/components/app-footer';
import HeroSection from './hero-section';
import AboutMeSection from './about-me-section';
import PersonalSkillsSection from './personal-skills-section';
import WorkExperiencesSection from './work-experiences-section';
import EducationsSection from './educations-section';
import ProjectsSection from './projects-section';
import HobbyProjectsSection from './hobby-projects-section';
import AwardsSection from './awards-section';
import ActivitiesSection from './activities-section';
import BuiltWithSection from './built-with-section';
import DownloadsSection from './downloads-section';
import profile from '@/data/profile.json';
import { Person } from 'schema-dts';

const jsonLd: Person = {
  '@type': 'Person',
  name: profile.fullName,
  disambiguatingDescription: `Malaysian ${profile.position}`,
  description: profile.shortDescription,
  birthDate: profile.birthDate,
  awards: [
    'Winner of Makeweekend Robotic Hackaton',
    'Winner of Pertandingan Kuiz ICT, UTHM',
  ],
};

export default function Page() {
  return (
    <main className="h-dvh" id="home">
      <BlueprintArrival target="/" />
      {' '}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <AppHeader />
      <div className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 animate-in fade-in slide-in-from-bottom-4 duration-1000 md:bottom-8">
        <AiifyButton />
      </div>
      <ScrollArea type="always" className="mt-[57px] md:mt-[69px]">
        <HeroSection />
        <AboutMeSection />
        <PersonalSkillsSection />
        <WorkExperiencesSection />
        <EducationsSection />
        <ProjectsSection />
        <HobbyProjectsSection />
        <AwardsSection />
        <ActivitiesSection />
        <BuiltWithSection />
        <DownloadsSection />
        <AppFooter />
      </ScrollArea>
    </main>
  );
}
