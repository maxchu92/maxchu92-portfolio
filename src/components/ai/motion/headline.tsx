'use client';

import { Fragment } from 'react';
import { useInView } from 'react-intersection-observer';
import { cn } from '@/lib/utils';

/** A section headline whose words swing up into place one after another. Takes the same markup as RichText. */
export default function Headline({
  text,
  accentClassName,
  className,
}: {
  text: string;
  accentClassName?: string;
  className?: string;
}) {
  const { ref, inView } = useInView({ triggerOnce: true, rootMargin: '0px 0px -12% 0px' });
  let n = 0;
  return (
    <h2 ref={ref} className={cn('hl', inView && 'is-in', className)}>
      {text.split('\n').map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(/(\*[^*]+\*)/).map((part, j) => {
            const accent = part.length > 2 && part.startsWith('*') && part.endsWith('*');
            return (accent ? part.slice(1, -1) : part).split(/(\s+)/).map((w, k) =>
              w.trim() ? (
                <span key={`${j}-${k}`} className="hl-mask">
                  <span className={cn('hl-word', accent && accentClassName)} style={{ transitionDelay: `${n++ * 80}ms` }}>
                    {w}
                  </span>
                </span>
              ) : (
                <Fragment key={`${j}-${k}`}>{w}</Fragment>
              )
            );
          })}
        </Fragment>
      ))}
    </h2>
  );
}
