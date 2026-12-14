import type { Metadata, Viewport } from 'next';
import { Archivo, Dancing_Script } from 'next/font/google';
import { AiArrivalGlow } from '@/components/ai-transition';
import { BlueprintArrival } from '@/components/blueprint-transition';
import { fill } from '@/components/ai/rich-text';
import copy from '@/data/ai-page.json';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
  display: 'swap',
});

// calligraphy font for the "Back to Classic Site" link
const script = Dancing_Script({
  subsets: ['latin'],
  weight: ['600'],
  variable: '--font-script',
  display: 'swap',
});

const title = copy.seo.title;
const description = fill(copy.seo.description, { years: new Date().getFullYear() - copy.since });

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  keywords: copy.seo.keywords,
  alternates: { canonical: '/ai' },
  openGraph: {
    title,
    description,
    url: '/ai',
    siteName: copy.seo.siteName,
    locale: 'en_US',
    type: 'profile',
    firstName: 'Max',
    lastName: 'Chu',
    username: 'maxchu92',
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0d0d0c' },
    { media: '(prefers-color-scheme: light)', color: '#f3f1ec' },
  ],
};

/* The AI version keeps its own font and palette, scoped to this wrapper so the
   classic site at / is unaffected. */
export default function AiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${archivo.variable} ${script.variable} ai-site font-ai text-paper`}>
      {children}
      <BlueprintArrival target="/ai" />
      <AiArrivalGlow />
    </div>
  );
}
