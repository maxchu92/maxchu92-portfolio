import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import { AiArrivalGlow } from '@/components/ai-transition';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
  display: 'swap',
});

const title = 'Max Chu - CTO @ FatHopes Energy | AI-first Portfolio';
const description =
  'Max Chu, CTO at FatHopes Energy in Malaysia: 12 years shipping web and mobile products by hand, now leading the move to AI-native products, agents and automation.';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  keywords: [
    'Max Chu',
    'maxchu92',
    'CTO',
    'Chief Technology Officer',
    'FatHopes Energy',
    'AI',
    'AI-first engineering',
    'AI-native products',
    'AI agents',
    'AI copilots',
    'AI automation',
    'generative AI',
    'LLM applications',
    'AI product development',
    'technology leadership',
    'Malaysia',
    'Kuala Lumpur',
    'Next.js',
    'React',
    'Flutter',
    '.NET',
    'portfolio',
  ],
  alternates: { canonical: '/ai' },
  openGraph: {
    title,
    description,
    url: '/ai',
    siteName: 'Max Chu Portfolio',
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
  themeColor: '#0d0d0c',
};

/* The AI version keeps its own font and palette, scoped to this wrapper so the
   classic site at / is unaffected. */
export default function AiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${archivo.variable} ai-site font-ai text-paper`}>
      {children}
      <AiArrivalGlow />
    </div>
  );
}
