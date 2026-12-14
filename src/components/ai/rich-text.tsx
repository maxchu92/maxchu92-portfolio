import { Fragment } from 'react';

type Vars = Record<string, string | number>;

/** Replaces `{name}` placeholders in copy from ai-page.json. */
export function fill(text: string, vars: Vars = {}) {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * Renders copy from ai-page.json: `\n` becomes a line break and `*text*` is wrapped
 * in a span with `accentClassName` (the highlighted part of a headline).
 */
export default function RichText({
  text,
  vars,
  accentClassName,
}: {
  text: string;
  vars?: Vars;
  accentClassName?: string;
}) {
  const lines = fill(text, vars).split('\n');
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(/(\*[^*]+\*)/).map((part, j) =>
            part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
              <span key={j} className={accentClassName}>
                {part.slice(1, -1)}
              </span>
            ) : (
              <Fragment key={j}>{part}</Fragment>
            )
          )}
        </Fragment>
      ))}
    </>
  );
}
