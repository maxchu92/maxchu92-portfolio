import copy from '@/data/ai-page.json';
import type { WorkItem } from './selected-work';

const labels = copy.work.labels;

/** App Store, Google Play and web links of a project. */
export default function WorkLinks({ item }: { item: WorkItem }) {
  const links = [
    [item.appStore, labels.appStore],
    [item.playStore, labels.playStore],
    [item.web, item.appStore || item.playStore ? labels.webApp : labels.website],
  ].filter(([href]) => href);
  if (!links.length) return null;
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
      {links.map(([href, label]) => (
        <a key={label} href={href} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
          {label} ↗
        </a>
      ))}
    </p>
  );
}
