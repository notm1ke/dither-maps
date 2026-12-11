import { defineConfig } from 'fumadocs-mdx/config';
import { remarkAutoTypeTable, createGenerator, createFileSystemGeneratorCache } from 'fumadocs-typescript';
import { transformerTwoslash } from 'fumadocs-twoslash';
import { createFileSystemTypesCache } from 'fumadocs-twoslash/cache-fs';
import { rehypeCodeDefaultOptions } from 'fumadocs-core/mdx-plugins';
import { fileURLToPath } from 'node:url';

// samples import the library by its package name; type-check them against its source
const src = fileURLToPath(new URL('../src/', import.meta.url));

const generator = createGenerator({
  cache: createFileSystemGeneratorCache('.cache/fumadocs-typescript'),
});

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [[remarkAutoTypeTable, { generator }]],
    rehypeCodeOptions: {
      transformers: [
        ...(rehypeCodeDefaultOptions.transformers ?? []),
        transformerTwoslash({
          typesCache: createFileSystemTypesCache({ dir: '.cache/twoslash' }),
          twoslashOptions: {
            compilerOptions: {
              paths: { 'dither-maps': [`${src}index.ts`], 'dither-maps/*': [`${src}*`] },
            },
          },
        }),
      ],
    },
  },
});
