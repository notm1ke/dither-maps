![dither-maps: dithered world maps for React and the canvas](https://raw.githubusercontent.com/notm1ke/dither-maps/master/.github/hero.png)

# dither-maps

[![npm version](https://img.shields.io/npm/v/dither-maps?color=8a7be0)](https://www.npmjs.com/package/dither-maps)

dither-maps is a TypeScript library for drawing dithered world maps on a canvas.

- The land is an ordered (Bayer) dither with soft coasts and patchy noise that can drift. A WebGL2 shader draws it, and a CPU fallback draws the same pixels.
- **Layers** draw over the land: great-circle arcs, and pins with labels.
- **Features** are add-ons on top of that: planes flying routes, country highlights, weighted places, day and night, a graticule, "you are here" beacons, a scrim behind text, and a devtools panel that shows what the map is drawing and why.
- The camera flies, fits bounds, pans and zooms.
- A DOM-free renderer produces SVG for Open Graph images.

**[View the docs](https://dither-maps.m1ke.co)**

## Contributing

```bash
bun run test        # vitest
bun run typecheck
bun run build
bun run docs        # the docs site at docs/ (Fumadocs), with a live story for every layer
bun run shoot http://localhost:3000 ./out   # screenshots every docs page and checks each map drew, with the docs running
bunx react-doctor@latest . --yes
bun run hero        # re-renders .github/hero.png from the docs' OG image, with the docs running (DOCS_URL, default :3000)
bun run pack        # dither-maps.tgz, to try a build in an app before publishing ("dither-maps": "file:…/dither-maps.tgz")
```

New add-ons go in `src/features/<name>/`. See [AGENTS.md](./AGENTS.md).

To release, bump `version` in `package.json`, push it, and publish a GitHub release tagged `v<version>`. The Publish workflow puts it on npm with provenance. A prerelease version (`1.0.0-beta.1`) goes out under the `next` tag.

## License

[MPL-2.0](./LICENSE.txt)
