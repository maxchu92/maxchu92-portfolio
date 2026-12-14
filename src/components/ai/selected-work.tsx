'use client';

import Image from 'next/image';
import Reveal from './reveal';
import RichText, { fill } from './rich-text';
import copy from '@/data/ai-page.json';

export type WorkItem = {
  key: string;
  name: string;
  description: string;
  years: string;
  kind: string;
  preview: string;
  stack: string[];
  appStore?: string;
  playStore?: string;
  web?: string;
};

export type WorkSectionCopy = {
  id: string;
  eyebrow: string;
  title: string;
  intro: string;
  summary: string;
};

const labels = copy.work.labels;

export default function SelectedWork({ items, section }: { items: WorkItem[]; section: WorkSectionCopy }) {
  const list = items;
  const since = items.reduce((m, i) => Math.min(m, Number(i.years.slice(0, 4))), 9999);

  return (
    <section id={section.id} className="tone-light bg-paper px-4 pb-24 pt-28 text-ink md:px-8 md:pb-32 md:pt-40">
      <div className="mb-16 grid gap-8 md:mb-24 md:grid-cols-12">
        <Reveal className="md:col-span-7">
          <p className="eyebrow mb-6 text-ink/50">{section.eyebrow}</p>
          <h2 className="display text-[clamp(3rem,7vw,6.5rem)]">
            <RichText text={section.title} accentClassName="text-ink/35" />
          </h2>
        </Reveal>
        <Reveal delay={120} className="self-end md:col-span-4 md:col-start-9">
          <p className="text-base leading-relaxed text-ink/70 md:text-lg">{section.intro}</p>
        </Reveal>
      </div>

      <ul className="border-t border-paper-line">
        {list.map((item, i) => (
          <li
            key={item.key}
            className="group grid grid-cols-[2.5rem_1fr] gap-x-4 border-b border-paper-line py-6 md:grid-cols-[4rem_minmax(0,1fr)] md:py-10 lg:grid-cols-[4rem_minmax(0,1fr)_minmax(20rem,30rem)] lg:gap-x-10"
          >
            <span className="pt-2 text-xs tabular-nums text-ink/50 md:pt-3">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="min-w-0">
              <h3 className="display text-[clamp(2.2rem,5vw,4.75rem)] text-ink">{item.name}</h3>
              <div className="mt-4 max-w-xl text-sm">
                <p className="text-ink/50">
                  {item.kind} · {item.years}
                </p>
                <p className="mt-1 text-ink/80">{item.description}</p>
                <p className="mt-2 text-xs text-ink/45">{item.stack.join(' · ')}</p>
                {(item.appStore || item.playStore || item.web) && (
                  <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                    {item.appStore && (
                      <a href={item.appStore} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                        {labels.appStore} ↗
                      </a>
                    )}
                    {item.playStore && (
                      <a href={item.playStore} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                        {labels.playStore} ↗
                      </a>
                    )}
                    {item.web && (
                      <a href={item.web} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                        {item.appStore || item.playStore ? labels.webApp : labels.website} ↗
                      </a>
                    )}
                  </p>
                )}
              </div>
            </div>
            <div className="relative col-start-2 mt-5 aspect-[16/9] overflow-hidden rounded-md bg-paper-2 md:max-w-2xl lg:col-start-3 lg:mt-0 lg:max-w-none">
              <Image
                src={item.preview}
                alt={`${item.name} screenshot`}
                fill
                sizes="(min-width: 1024px) 30rem, 90vw"
                className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-10 text-sm">
        <p className="text-ink/60">{fill(section.summary, { count: items.length, since })}</p>
      </div>
    </section>
  );
}
