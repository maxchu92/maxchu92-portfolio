import type { Metadata } from 'next';

/*
 * A Pocket City of Bukit Bintang, Kuala Lumpur: the junction, Lot 10, WOLO and the front of Pavilion.
 * Built by the pocket-city skill from pocket-city/bukit-bintang/; this route only shows the page full screen.
 * Not linked from the site and kept out of search.
 */
export const metadata: Metadata = {
  title: { absolute: 'Pocket City · Bukit Bintang' },
  robots: { index: false, follow: false },
};

export default function BukitBintangPage() {
  return (
    <iframe
      src="/pocket-city/bukit-bintang.html"
      title="Pocket City of Bukit Bintang, Kuala Lumpur"
      className="fixed inset-0 h-dvh w-screen border-0"
    />
  );
}
