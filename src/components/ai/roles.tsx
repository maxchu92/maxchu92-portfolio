import copy from '@/data/ai-page.json';
import { cn } from '@/lib/utils';

/** What Max did on a project. */
export default function Roles({ roles, className }: { roles: string[]; className?: string }) {
  if (!roles.length) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5 text-xs', className)}>
      <span className="mr-1.5 text-flame">{copy.work.labels.role}</span>
      <ul className="contents">
        {roles.map((r) => (
          <li key={r} className="rounded-full border border-ink/20 px-2.5 py-1 leading-none text-ink/75">
            {r}
          </li>
        ))}
      </ul>
    </div>
  );
}
