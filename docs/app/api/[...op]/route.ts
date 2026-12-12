import { createRouteHandler } from '@openpanel/nextjs/server';

// Analytics events go through the site's own domain to the OpenPanel API, so blockers of third-party hosts don't drop
// them. Only POST: the handler's GET would serve the tracking script from openpanel.dev, and ours is self-hosted
// (NEXT_PUBLIC_OPENPANEL_CDN_URL)
export const { POST } = createRouteHandler({
  apiUrl: process.env.NEXT_PUBLIC_OPENPANEL_API_URL,
});
