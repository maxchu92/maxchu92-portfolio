import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export type ShareCopy = { byline: string; badge: string; line1: string; line2: string; highlight: string; url: string };

/** The 1200×630 picture shown when a page is shared. */
export function shareCard(share: ShareCopy) {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 64,
          background: '#0d0d0c',
          color: '#e9e6df',
          position: 'relative',
        }}
      >
        {/* rainbow edge, echoing the site transition */}
        {[
          { top: 0, left: 0, right: 0, height: 12, angle: '90deg' },
          { bottom: 0, left: 0, right: 0, height: 12, angle: '270deg' },
          { top: 0, bottom: 0, left: 0, width: 12, angle: '180deg' },
          { top: 0, bottom: 0, right: 0, width: 12, angle: '0deg' },
        ].map(({ angle, ...pos }, i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              display: 'flex',
              ...pos,
              backgroundImage: `linear-gradient(${angle}, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55)`,
            }}
          />
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28, opacity: 0.75 }}>
          <span>{share.byline}</span>
          <span style={{ display: 'flex', alignItems: 'center', color: '#f2601c' }}>
            <span style={{ width: 14, height: 14, borderRadius: 7, background: '#f2601c', marginRight: 12 }} />
            {share.badge}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 120, letterSpacing: -5, lineHeight: 1 }}>
          <span style={{ opacity: 0.4 }}>{share.line1}</span>
          <span style={{ display: 'flex' }}>
            {share.line2}&nbsp;<span style={{ color: '#f2601c' }}>{share.highlight}</span>
          </span>
        </div>
        <div style={{ display: 'flex', fontSize: 26, opacity: 0.55 }}>
          {share.url}
        </div>
      </div>
    ),
    size
  );
}
