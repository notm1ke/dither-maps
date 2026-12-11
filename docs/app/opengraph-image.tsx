import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { staticLandPath, staticLayout } from 'dither-maps/static';
import { H, RUNS, W } from '@/components/mark-pixels';

// GitHub's social preview size. The README's hero is this image: with the docs running, `bun run hero` saves it to .github/hero.png
export const size = { width: 1280, height: 640 };
export const contentType = 'image/png';
export const alt = 'dither-maps: dithered world maps for React and the canvas';

const PAGE = '#121212';
const LAND = '#b19eef';
const INK = '#eeeaff';

/** The mark: `scale` CSS pixels per pixel, the same grid the name's pixel font is set on. */
const mark = (scale: number) => (
  <svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`}>
    {RUNS.map((r) => (
      <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={LAND} />
    ))}
  </svg>
);

export default async function OpenGraphImage() {
  const { width, height } = size;
  const layout = staticLayout(width, height, { zoom: 1.05, centerLon: 10, centerLat: 30 });

  const [pixel, mono] = await Promise.all([
    // literal paths, so the build traces just these two files
    readFile(join(process.cwd(), 'app/fonts/GeistPixel-Square.ttf')),
    readFile(join(process.cwd(), 'app/fonts/GeistMono-Regular.ttf')),
  ]);

  // Geist Pixel's pixel is 1/13.16 of its size: 6 CSS px per pixel, to match the mark at scale 6
  const SCALE = 6;

  return new ImageResponse(
    <div style={{ display: 'flex', position: 'relative', width, height, background: PAGE }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', left: 0, top: 0 }}>
        <path d={staticLandPath(layout, { cell: 3, landDensity: 0.6, oceanDensity: 0.04 })} fill={LAND} fillOpacity={0.5} />
      </svg>

      {/* darkest where the words go, like the docs' hero scrim */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width,
          height,
          backgroundImage: 'radial-gradient(ellipse at 0% 100%, rgba(18,18,18,0.98) 0%, rgba(18,18,18,0.92) 38%, rgba(18,18,18,0) 78%)',
        }}
      />

      <div style={{ position: 'absolute', left: 72, bottom: 64, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {mark(SCALE)}
          <div style={{ display: 'flex', fontFamily: 'GeistPixel', fontSize: 13.16 * SCALE, lineHeight: 1, color: INK, marginLeft: 28 }}>
            dither-maps
          </div>
        </div>
        <div style={{ display: 'flex', fontFamily: 'GeistMono', fontSize: 30, color: '#a1a1aa', marginTop: 30 }}>
          Dithered world maps for React and the canvas.
        </div>
        <div style={{ display: 'flex', fontFamily: 'GeistMono', fontSize: 26, color: LAND, marginTop: 14 }}>$ bun install dither-maps</div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: 'GeistPixel', data: pixel, style: 'normal', weight: 400 },
        { name: 'GeistMono', data: mono, style: 'normal', weight: 400 },
      ],
    },
  );
}
