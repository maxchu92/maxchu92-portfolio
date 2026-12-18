import { redirect } from 'next/navigation';

/*
 * /pocket-city opens the default city, Shibuya. Each city has its own route:
 * /pocket-city/shibuya and /pocket-city/bukit-bintang.
 */
export default function PocketCityPage() {
  redirect('/pocket-city/shibuya');
}
