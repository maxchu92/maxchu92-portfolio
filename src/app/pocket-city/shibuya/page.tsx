import type { Metadata } from 'next';

/*
 * A Pocket City of Shibuya Center-gai, used as the reference for rebuilding the game map (map-v2).
 * The page itself is one self-contained HTML file built by the pocket-city skill (pocket-city/ in the repo root);
 * this route only shows it full screen. Not linked from the site and kept out of search.
 */
export const metadata: Metadata = {
  title: { absolute: 'Pocket City · Shibuya Center-gai' },
  robots: { index: false, follow: false },
};

export default function ShibuyaPage() {
  return (
    <iframe
      src="/pocket-city/shibuya-center-gai.html"
      title="Pocket City of Shibuya Center-gai"
      className="fixed inset-0 h-dvh w-screen border-0"
    />
  );
}
