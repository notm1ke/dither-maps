import { H, RUNS, W } from '@/components/mark-pixels';

// the logo's mark on a dark rounded square, so it reads on light and dark tab bars alike
export const size = { width: 32, height: 32 };
export const contentType = 'image/svg+xml';

/** The mark's pixels as an SVG, `pad` pixels of tile around it. Shared with the apple icon. */
export const markTile = (pad = 2) => {
  const side = W + pad * 2;
  const top = (side - H) / 2;
  const rects = RUNS.map((r) => `<rect x="${r.x + pad}" y="${r.y + top}" width="${r.w}" height="1"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" rx="4" fill="#121212"/><g fill="#b19eef">${rects}</g></svg>`;
};

export default function Icon() {
  return new Response(markTile(), { headers: { 'Content-Type': contentType } });
}
