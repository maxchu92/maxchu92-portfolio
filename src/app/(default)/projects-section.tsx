import projects from '@/data/projects.json';
import ProjectList from './project-list';

export default function ProjectsSection() {
  return (
    <ProjectList
      id="projects-section"
      title="Corporate Projects"
      itemLabel="Project"
      anchorPrefix="proj"
      items={projects}
    />
  );
}
