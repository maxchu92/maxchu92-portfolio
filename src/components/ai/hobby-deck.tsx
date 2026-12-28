'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef } from 'react';
import { clamp, onFrame, reducedMotion } from './motion/ticker';
import CodeCover, { type CodeCoverHandle } from './motion/code-cover';
import Roles from './roles';
import WorkLinks from './work-links';
import type { WorkItem } from './selected-work';

/**
 * Hobby projects as a deck: each card slides over the one before, which sinks back into the pile. The picture
 * arrives as source code and turns into the app. With "reduce motion" on they are plain cards, one under another.
 */
export default function HobbyDeck({ items }: { items: WorkItem[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const covers = useRef<(CodeCoverHandle | null)[]>([]);

  useEffect(() => {
    const root = ref.current;
    if (!root || reducedMotion()) return;
    root.classList.add('is-deck');
    const slots = Array.from(root.querySelectorAll<HTMLElement>('[data-slot]'));
    const cards = slots.map((s) => s.firstElementChild as HTMLElement);
    const off = onFrame(({ v, vh }) => {
      const r = root.getBoundingClientRect();
      if (r.top > vh || r.bottom < 0) return;
      const style = getComputedStyle(slots[0]);
      const step = slots[0].offsetHeight + parseFloat(style.marginBottom);
      const pin = parseFloat(style.top);
      // how far each card has come: 0 at the bottom of the screen, 1 in its place on the pile
      const come = slots.map((_, i) => clamp((vh - (r.top + i * step)) / (vh - pin)));
      cards.forEach((card, i) => {
        const under = come.slice(i + 1).reduce((s, c) => s + c, 0);
        const c = come[i];
        const tilt = (1 - c) * 16 * (i % 2 ? -1 : 1);
        card.style.transform = `perspective(1400px) translateY(${(-under * 10).toFixed(1)}px) scale(${(1 - under * 0.05).toFixed(4)}) rotateX(${((1 - c) * -28 - v * 5).toFixed(2)}deg) rotateZ(${(tilt * 0.3).toFixed(2)}deg)`;
        card.style.setProperty('--sunk', String(clamp(under) * 0.55));
        // code -> app: starts as the card arrives, done shortly after it lands
        const top = r.top + i * step;
        covers.current[i]?.draw(clamp((vh * 0.55 - top) / (vh * 0.75)));
      });
    });
    return () => {
      off();
      root.classList.remove('is-deck');
    };
  }, [items.length]);

  return (
    <ol ref={ref} className="deck">
      {items.map((item, i) => (
        <li key={item.key} data-slot className="deck-slot" style={{ '--i': i } as React.CSSProperties}>
          <DeckCard item={item} i={i} total={items.length} covers={covers} />
        </li>
      ))}
    </ol>
  );
}

function DeckCard({
  item,
  i,
  total,
  covers,
}: {
  item: WorkItem;
  i: number;
  total: number;
  covers: React.RefObject<(CodeCoverHandle | null)[]>;
}) {
  const handle = useCallback(
    (h: CodeCoverHandle | null) => {
      covers.current[i] = h;
    },
    [covers, i]
  );
  return (
    <article className="deck-card border border-paper-line bg-paper-2">
      <div className="deck-text">
        <p className="deck-meta flex justify-between gap-4 text-xs tabular-nums text-ink/50">
          <span>
            <span className="text-flame">{String(i + 1).padStart(2, '0')}</span> / {String(total).padStart(2, '0')}
          </span>
          <span>
            {item.kind} · {item.years}
          </span>
        </p>
        <div className="deck-title">
          <h3 className="display">{item.name}</h3>
          <p className="mt-3 max-w-md text-base leading-relaxed text-ink/80">{item.description}</p>
          <WorkLinks item={item} />
        </div>
        <div className="deck-roles">
          <Roles roles={item.roles} />
          <p className="mt-4 text-xs text-ink/45">{item.stack.join(' · ')}</p>
        </div>
      </div>
      <div className="deck-shot">
        {/* the whole picture always shows; a blurred copy fills whatever the frame has left over */}
        <Image src={item.preview} alt="" aria-hidden fill sizes="10vw" className="deck-glow object-cover" />
        <div className="deck-picture">
          <Image
            src={item.preview}
            alt={`${item.name} screenshot`}
            fill
            sizes="(min-width: 768px) 90vw, 100vw"
          />
        </div>
        <CodeCover name={item.name} stack={item.stack} handle={handle} />
      </div>
    </article>
  );
}
