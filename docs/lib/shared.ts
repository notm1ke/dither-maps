import { createGetUrl } from 'fumadocs-core/source';

export const appName = 'dither-maps';
export const docsRoute = '/docs';
export const docsImageRoute = '/og/docs';

// the repository isn't public yet: fill this in once it is
export const gitConfig = {
  user: '',
  repo: 'dither-maps',
  branch: 'main',
};

const getImageUrl = createGetUrl(docsImageRoute);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, 'image.png'];

  return { segments, url: getImageUrl(segments, page.locale) };
}
