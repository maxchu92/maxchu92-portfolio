import CityPage, { cityMetadata } from '@/components/pocket-city/city-page';

export const metadata = cityMetadata('bukit-bintang');

export default function Page() {
  return <CityPage id="bukit-bintang" />;
}
