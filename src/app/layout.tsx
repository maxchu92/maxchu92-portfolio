import './globals.css';
import type { Metadata } from 'next';
import { poppins } from '@/fonts';
import { Analytics } from '@vercel/analytics/react';
import MultiProvider from '@/components/multi-provider';
import { BlueprintHistory } from '@/components/blueprint-transition';
//import profile from '@/data/profile.json';


const description =
  'Max Chu is Chief Technology Officer at FatHopes Energy in Malaysia. See the web and mobile apps, work experience, skills and awards of a full-stack developer turned tech leader.';

export const metadata: Metadata = {
  metadataBase: new URL('https://maxchu92-portfolio.vercel.app'),
  alternates: { canonical: '/' },
  title: {
    template: '%s | Max Chu - CTO @ FatHopes Energy | Portfolio',
    default: 'Max Chu - CTO @ FatHopes Energy | Portfolio',
  },
  description,
  keywords: [
    'Max Chu',
    'maxchu92',
    'CTO',
    'Chief Technology Officer',
    'FatHopes Energy',
    'Malaysia',
    'Kuala Lumpur',
    'full-stack developer',
    'web developer',
    'mobile app developer',
    'software portfolio',
    'React',
    'Next.js',
    'Flutter',
    '.NET',
    'C#',
  ],
  authors: [{ name: 'Max Chu' }],
  viewport: {
    width: 'device-width',
    initialScale: 1,
  },
  robots: {
    index: true,
    follow: true,
  },
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
  openGraph: {
    title: `Max Chu - CTO @ FatHopes Energy | Portfolio`,
    description,
    url: 'https://maxchu92-portfolio.vercel.app/',
    siteName: 'Max Chu Portfolio',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `Max Chu - CTO @ FatHopes Energy | Portfolio`,
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${poppins.className} antialiased min-h-screen`}>
        <BlueprintHistory />
        <MultiProvider>{children}</MultiProvider>
        <Analytics />
      </body>
    </html>
  );
}
