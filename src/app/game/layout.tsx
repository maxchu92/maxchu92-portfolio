import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import projects from '@/data/projects.json';
import hobbyProjects from '@/data/hobby-projects.json';
import copy from '@/data/game-page.json';
import { fill } from '@/components/ai/rich-text';

const archivo = Archivo({ subsets: ['latin'], variable: '--font-archivo', display: 'swap' });

const description = fill(copy.seo.description, { projects: projects.length + hobbyProjects.length });

export const metadata: Metadata = {
  title: { absolute: copy.seo.title },
  description,
  alternates: { canonical: '/game' },
  openGraph: { title: copy.seo.title, description, url: '/game' },
  twitter: { card: 'summary_large_image', title: copy.seo.title, description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0d0d0c' },
    { media: '(prefers-color-scheme: light)', color: '#f3f1ec' },
  ],
};

/* The game reuses the AI site's palette and theme switching (.ai-site), with its own fonts. */
export default function GameLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${archivo.variable} ai-site game-site font-ai text-paper`}>
      {children}
    </div>
  );
}
