import { RootProvider } from 'fumadocs-ui/provider/next';
import type { Metadata } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistPixelSquare } from 'geist/font/pixel';
import { GeistSans } from 'geist/font/sans';
import './global.css';

// the docs will live on a subdomain of m1ke.co; until then, Vercel's own URL or localhost
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  // the home page is just the name; a docs page's title (from its front matter) gets the name after it
  title: { default: 'dither-maps', template: '%s | dither-maps' },
  description: 'A TypeScript library for dithered world maps on a canvas, with layers for routes, pins, planes, countries and more.',
};

export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${GeistPixelSquare.variable}`} suppressHydrationWarning>
      <body className="flex flex-col min-h-screen">
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  );
}
