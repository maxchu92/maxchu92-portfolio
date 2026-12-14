import hobbyProjects from '@/data/hobby-projects.json';
import ProjectList from './project-list';

export default function HobbyProjectsSection() {
  return (
    <ProjectList
      id="hobby-projects-section"
      title="Hobby Projects"
      itemLabel="Hobby"
      anchorPrefix="hobby"
      items={hobbyProjects}
    />
  );
}
