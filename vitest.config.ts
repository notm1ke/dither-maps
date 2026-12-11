import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
	// tests may import the way an app does; these point the package names at the source
	resolve: {
		alias: [
			{ find: /^dither-maps$/, replacement: src("index.ts") },
			{ find: /^dither-maps\/(.+)$/, replacement: src("$1/index.ts") },
		],
	},
	test: {
		include: ["test/**/*.test.ts"],
		environment: "node",
	},
});
