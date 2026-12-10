import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
  display: 'swap',
});

const title = 'Max Chu - CTO @ FatHopes Energy | AI-first Portfolio';
const description =
  'Max Chu, CTO at FatHopes Energy: 12 years shipping web and mobile products by hand, now building AI-native products.';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/ai' },
  openGraph: { title, description, url: 'https://maxchu92-portfolio.vercel.app/ai' },
  twitter: { title, description },
};

export const viewport: Viewport = {
  themeColor: '#0d0d0c',
};

/* The AI version keeps its own font and palette, scoped to this wrapper so the
   classic site at / is unaffected. */
export default function AiLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${archivo.variable} ai-site font-ai text-paper`}>{children}</div>;
}
