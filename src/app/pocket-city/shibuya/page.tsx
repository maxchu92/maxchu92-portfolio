import CityPage, { cityMetadata } from '@/components/pocket-city/city-page';

export const metadata = cityMetadata('shibuya');

export default function Page() {
  return <CityPage id="shibuya" />;
}
