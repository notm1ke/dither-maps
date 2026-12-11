import { ImageResponse } from 'next/og';
import { markTile } from './icon';

// home-screen icons are opaque squares that the system rounds itself: a PNG of the same tile
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  const src = `data:image/svg+xml;base64,${Buffer.from(markTile(3).replace(' rx="4"', '')).toString('base64')}`;
  return new ImageResponse(<img src={src} width={180} height={180} alt="" />, size);
}
