import type { NextConfig } from 'next';
const { version } = require('./package.json');

const nextConfig: NextConfig = {
  /* config options here */
  env: {
    version,
  },
  async headers() {
    return [
      {
        // the raw city files: search should show the page around them (/pocket-city/shibuya), not the bare file
        source: '/pocket-city/:file(.+\\.html)',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, indexifembedded' }],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'img.shields.io',
        port: '',
        pathname: '/badge/**',
        search: '',
      },
    ],
  },
};

export default nextConfig;
