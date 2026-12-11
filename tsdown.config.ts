import { defineConfig } from "tsdown";

export default defineConfig({
	entry: { index: "src/index.ts", features: "src/features/index.ts", react: "src/react/index.ts", static: "src/static.ts" },
	format: "esm",
	dts: true,
	platform: "neutral",
	target: "es2022",
	// world-atlas's 110m outlines are bundled in, and the 50m ones become lazy chunks: consumers never import JSON themselves
	external: ["react", "react/jsx-runtime", "react-dom", "d3-geo", "topojson-client"],
	clean: true,
});
