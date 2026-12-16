/*
 * The site's fonts, self-hosted (latin subset, woff2) so builds never depend on reaching Google Fonts.
 * Each font is declared once here and imported wherever it's used, so pages share the same files.
 */
import localFont from 'next/font/local';

export const poppins = localFont({
  src: [
    { path: './poppins-400.woff2', weight: '400', style: 'normal' },
    { path: './poppins-500.woff2', weight: '500', style: 'normal' },
    { path: './poppins-600.woff2', weight: '600', style: 'normal' },
    { path: './poppins-700.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
});

/** variable weight, 100–900 */
export const archivo = localFont({
  src: './archivo-variable.woff2',
  weight: '100 900',
  variable: '--font-archivo',
  display: 'swap',
});

/** calligraphy font for the "Back to Classic Site" link */
export const dancingScript = localFont({
  src: './dancing-script-600.woff2',
  weight: '600',
  variable: '--font-script',
  display: 'swap',
});

export const chakraPetch = localFont({
  src: [
    { path: './chakra-petch-400.woff2', weight: '400', style: 'normal' },
    { path: './chakra-petch-500.woff2', weight: '500', style: 'normal' },
    { path: './chakra-petch-600.woff2', weight: '600', style: 'normal' },
    { path: './chakra-petch-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-hud',
  display: 'swap',
});

export const shareTechMono = localFont({
  src: './share-tech-mono-400.woff2',
  weight: '400',
  display: 'swap',
});
