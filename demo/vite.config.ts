import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [react()],
	resolve: {
		alias: [
			{ find: /^dither-maps\/(.*)$/, replacement: fileURLToPath(new URL("../src/$1", import.meta.url)) },
			{ find: /^dither-maps$/, replacement: fileURLToPath(new URL("../src/index.ts", import.meta.url)) },
		],
	},
});
