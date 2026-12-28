import copy from '@/data/ai-page.json';
import { shareCard } from '@/lib/share-card';

export { size, contentType } from '@/lib/share-card';
export const alt = copy.seo.shareImage.alt;

export default function OpengraphImage() {
  return shareCard(copy.seo.shareImage);
}
