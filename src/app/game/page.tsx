import { Archivo } from 'next/font/google';
import GameLoader from '@/components/game/game-loader';

const archivo = Archivo({ subsets: ['latin'], weight: ['500', '600'], display: 'swap' });

export default function GamePage() {
  // pass the real font-family name so canvas-drawn signs use the same typeface as the HUD
  return <GameLoader font={archivo.style.fontFamily} />;
}
