import { archivo } from '@/fonts';
import GameLoader from '@/components/game/game-loader';

export default function GamePage() {
  // pass the real font-family name so canvas-drawn signs use the same typeface as the HUD
  return <GameLoader font={archivo.style.fontFamily} />;
}
