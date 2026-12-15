'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import copy from '@/data/game-page.json';
import BootTerminal from './boot-terminal';

// three.js only loads on /game, in the browser
const Game = dynamic(() => import('./game'), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-[#03080c]" />,
});

function hasWebgl() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function GameLoader({ font }: { font: string }) {
  const [state, setState] = useState<'checking' | 'ok' | 'none'>('checking');
  useEffect(() => {
    if (!hasWebgl()) return setState('none');
    // canvas text needs the web font loaded before the signs are drawn
    document.fonts.load(`600 40px ${font}`).finally(() => setState('ok'));
  }, [font]);

  // the terminal stays mounted in one place from the first check until the drop begins
  if (state !== 'none')
    return (
      <>
        {state === 'ok' ? <Game font={font} /> : <div className="fixed inset-0 bg-[#03080c]" />}
        <BootTerminal />
      </>
    );
  if (state === 'none') {
    const n = copy.noWebgl;
    return (
      <div className="tone-dark fixed inset-0 grid place-items-center bg-ink p-6 text-paper">
        <div className="max-w-md text-center">
          <h1 className="text-3xl tracking-tight">{n.title}</h1>
          <p className="mt-4 text-paper/70">{n.body}</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/ai" className="rounded-full bg-paper px-5 py-2.5 text-sm text-ink">{n.ai}</Link>
            <Link href="/" className="rounded-full border border-paper/40 px-5 py-2.5 text-sm">{n.classic}</Link>
          </div>
        </div>
      </div>
    );
  }
}
