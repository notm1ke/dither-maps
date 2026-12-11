import { vi } from "vitest";
import { DitherMap, type DitherMapOptions, type FrameState } from "../src/engine";
import { createLayout, type Camera } from "../src/geo";
import { QUIET_STYLE } from "../src/style";

/** A frame for calling a layer by hand: the world at zoom 1 in a 1200×700 box. No map, no DOM. */
export const frame = (over: Partial<FrameState> = {}, camera: Camera = { zoom: 1, centerLon: 0, centerLat: 30 }): FrameState => ({
	map: { invalidate() {}, background: null } as unknown as DitherMap,
	layout: createLayout(1200, 700, 1, camera),
	time: 0,
	dt: 0.1,
	style: QUIET_STYLE,
	cell: 2,
	moving: false,
	frozen: false,
	...over,
});

/** Runs a layer's `update` until it stops asking for frames (or gives up), as the map's loop would. */
export const settle = (layer: { update?(state: FrameState): boolean | void }, state: Partial<FrameState> = {}, limit = 600) => {
	for (let i = 0; i < limit; i++) if (!layer.update?.(frame(state))) return i;
	return limit;
};

/** Every `putImageData` a stub context was given, so a test can read what was painted without real pixels. */
export const painted: ImageData[] = [];

/**
 * A 2D context that keeps its state (fillStyle, globalAlpha…) and records `putImageData`, and does nothing for drawing
 * calls. Reads come back empty: a stroke never covers anything. Enough to run the engine and layers in Node.
 */
const stubContext = (canvas: StubCanvas) => {
	const blank = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
	const known: Record<string, unknown> = {
		canvas,
		getImageData: (_x: number, _y: number, w: number, h: number) => blank(w, h),
		createImageData: (w: number, h: number) => blank(w, h),
		putImageData: (image: ImageData) => painted.push(image),
		createPattern: () => ({}),
		measureText: (text: string) => ({ width: text.length * 6, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
	};
	return new Proxy(known, {
		get: (target, name: string) => (name in target ? target[name] : () => undefined),
		set: (target, name: string, value) => {
			target[name] = value;
			return true;
		},
	});
};

type StubCanvas = { width: number; height: number; style: Record<string, string>; parentElement: null; getContext(): unknown };

export const stubCanvas = (): StubCanvas => {
	const canvas: StubCanvas = {
		width: 300,
		height: 150,
		style: {},
		parentElement: null,
		getContext: () => context,
	};
	const context = stubContext(canvas);
	return canvas;
};

/** `document.createElement("canvas")` and `ImageData`, stubbed for the test file that calls it. */
export const stubDom = () => {
	vi.stubGlobal("document", { createElement: () => stubCanvas() });
	vi.stubGlobal(
		"ImageData",
		class {
			data: Uint8ClampedArray;
			constructor(
				readonly width: number,
				readonly height: number,
			) {
				this.data = new Uint8ClampedArray(width * height * 4);
			}
		},
	);
};

/** A map on a stub canvas with the CPU renderer, sized and drawn once. Needs `stubDom()`. */
export const makeMap = (options: DitherMapOptions = {}, width = 1200, height = 700) => {
	const map = new DitherMap(stubCanvas() as unknown as HTMLCanvasElement, {
		renderer: "cpu",
		container: false,
		reducedMotion: false,
		...options,
	});
	map.resize(width, height, 1);
	return map;
};
