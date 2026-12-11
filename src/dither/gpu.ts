import { hexToRgb } from "../color";
import type { Camera, Layout } from "../geo";
import { drawLandCoverage } from "../land";
import { styleKey, type DitherStyle } from "../style";
import { bayerMatrix, ditherCell } from "./bayer";
import { noiseFrame, toneOf, type NoiseFrame } from "./frame";
import { NOISE_SIZE, sharedNoise } from "./noise";
import { canvas2d, type DitherRenderer } from "./renderer";

const FULLSCREEN = `#version 300 es
void main() {
	vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** First half of the blur (across). Two box blurs in a row are one triangle kernel. */
const BLUR_ACROSS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCover;
uniform int uRadius;
uniform int uCols;
out vec4 color;

void main() {
	ivec2 p = ivec2(gl_FragCoord.xy);
	float span = float(uRadius * 2 + 1);
	float sum = 0.0;
	for (int k = -24; k <= 24; k++) {
		if (abs(k) > uRadius * 2) continue;
		int x = clamp(p.x + k, 0, uCols - 1);
		sum += (span - float(abs(k))) / (span * span) * texelFetch(uCover, ivec2(x, p.y), 0).r;
	}
	color = vec4(sum, 0.0, 0.0, 1.0);
}`;

/** Second half of the blur (down), then the dither: tone from land coverage and noise, compared with a Bayer threshold. */
const DITHER = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uBlurred;
uniform sampler2D uNoise;
uniform ivec2 uSize;
uniform int uRadius;
uniform int uN;
uniform float uBayer[64];
uniform float uLevels;
uniform float uStep;
uniform float uDrift;
uniform float uZoom;
uniform vec2 uWorldOffset;
uniform vec3 uColor;
uniform float uAlpha;
uniform float uLandBase;
uniform float uLandSwing;
uniform float uSeaSwing;
out vec4 color;

float noiseAt(vec2 p) {
	int nx = int(floor(p.x * uStep + uDrift)) & 255;
	int ny = int(floor(p.y * uStep + uDrift * 0.6)) & 255;
	return texelFetch(uNoise, ivec2(nx, ny), 0).r;
}

void main() {
	int x = int(gl_FragCoord.x);
	// rows count from the top, as in the canvas
	int y = uSize.y - 1 - int(gl_FragCoord.y);

	float span = float(uRadius * 2 + 1);
	float coverage = 0.0;
	for (int k = -24; k <= 24; k++) {
		if (abs(k) > uRadius * 2) continue;
		int row = clamp(y + k, 0, uSize.y - 1);
		coverage += (span - float(abs(k))) / (span * span) * texelFetch(uBlurred, ivec2(x, row), 0).r;
	}

	// this pixel's place in the world, in the cells of the anchor view
	vec2 cell = vec2(float(x), float(y));
	vec2 world = (cell - vec2(uSize) * 0.5) / uZoom + uWorldOffset + vec2(uSize) * 0.5;

	// Zoomed in, world-anchored patches would grow with the map. Sampling the next finer scale each time the zoom doubles,
	// and fading between them, keeps them about their usual size.
	float level = log2(max(uZoom, 1.0));
	float whole = floor(level);
	float blend = level - whole;
	float scale = exp2(whole);

	float fine = noiseAt(world * scale);
	float finer = noiseAt(world * scale * 2.0);
	// two unrelated samples averaged are flatter than one, which would fade the patches out half way between scales
	float noise = 0.5 + (mix(fine, finer, blend) - 0.5) / sqrt((1.0 - blend) * (1.0 - blend) + blend * blend);

	float tone = uSeaSwing * noise * (1.0 - coverage) + (uLandBase + uLandSwing * noise) * coverage;

	float threshold = (uBayer[(y & (uN - 1)) * uN + (x & (uN - 1))] + 0.5) / uLevels;
	// premultiplied, which is what a WebGL canvas composites as
	color = tone > threshold ? vec4(uColor * uAlpha, uAlpha) : vec4(0.0);
}`;

type Program = { p: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
	const shader = gl.createShader(type)!;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(shader);
		gl.deleteShader(shader);
		throw new Error(`shader: ${log}`);
	}
	return shader;
};

const program = (gl: WebGL2RenderingContext, fragment: string): Program => {
	const p = gl.createProgram()!;
	gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, FULLSCREEN));
	gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fragment));
	gl.linkProgram(p);
	if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(p)}`);

	const locations = new Map<string, WebGLUniformLocation | null>();
	return {
		p,
		at: (name) => {
			if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name));
			return locations.get(name)!;
		},
	};
};

const texture = (gl: WebGL2RenderingContext) => {
	const t = gl.createTexture()!;
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	return t;
};

/**
 * One WebGL 2 context for every map on the page: browsers allow only about 16, and a page of map cards would run out.
 * Each map shades into it in turn and copies its pixels out to a canvas of its own straight away.
 */
class SharedGl {
	private static instance: SharedGl | null | undefined;

	/** The shared context, or `null` when this machine can't do it (no WebGL 2, or the shaders won't build). */
	static get(): SharedGl | null {
		if (SharedGl.instance === undefined) {
			try {
				SharedGl.instance = new SharedGl();
			} catch {
				SharedGl.instance = null;
			}
		}
		return SharedGl.instance;
	}

	readonly canvas = document.createElement("canvas");
	readonly gl: WebGL2RenderingContext;
	across!: Program;
	dither!: Program;
	noise!: WebGLTexture;
	/** goes up each time the context is restored: textures made before then are gone */
	generation = 0;
	lost = false;

	private constructor() {
		const gl = this.canvas.getContext("webgl2", {
			alpha: true,
			premultipliedAlpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			// it's copied out right after it's drawn, but some browsers clear it at odd times without this
			preserveDrawingBuffer: true,
			powerPreference: "high-performance",
		});
		if (!gl) throw new Error("no webgl2");
		this.gl = gl;
		this.setup();

		this.canvas.addEventListener("webglcontextlost", (event) => {
			event.preventDefault();
			this.lost = true;
		});
		this.canvas.addEventListener("webglcontextrestored", () => {
			this.setup();
			this.generation++;
			this.lost = false;
		});
	}

	private setup() {
		const { gl } = this;
		this.across = program(gl, BLUR_ACROSS);
		this.dither = program(gl, DITHER);
		this.noise = texture(gl);

		const noise = sharedNoise();
		const bytes = new Uint8Array(noise.length);
		for (let i = 0; i < noise.length; i++) bytes[i] = Math.round(noise[i] * 255);
		gl.bindTexture(gl.TEXTURE_2D, this.noise);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE_SIZE, NOISE_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
	}

	/** Grows the drawing buffer to fit (it never shrinks: assigning a canvas's size clears it and costs a reallocation). */
	fit(cols: number, rows: number) {
		if (this.canvas.width < cols) this.canvas.width = cols;
		if (this.canvas.height < rows) this.canvas.height = rows;
	}
}

/** The dither on the GPU: only the land outline is drawn on the CPU, the blur, noise and dither run as shaders. */
export class GpuDitherRenderer implements DitherRenderer {
	readonly kind = "gpu";

	/** `null` when this machine can't do it; use `CpuDitherRenderer` then. */
	static create(): GpuDitherRenderer | null {
		const shared = SharedGl.get();
		return shared ? new GpuDitherRenderer(shared) : null;
	}

	private cover = canvas2d();
	private out = canvas2d();
	private coverTexture: WebGLTexture | null = null;
	private blurTexture: WebGLTexture | null = null;
	private framebuffer: WebGLFramebuffer | null = null;
	private generation = -1;

	private cols = 0;
	private rows = 0;
	private cell = 1;
	private layout: Layout | null = null;
	private detailed = false;
	private frame: NoiseFrame = { zoom: 1, offset: [0, 0], step: 1 };

	private coverageDirty = true;
	private blurRadius = -1;
	private key = "";
	private matrix = new Float32Array(64);
	private matrixSize = 0;

	private constructor(private shared: SharedGl) {}

	get cellSize() {
		return this.cell;
	}

	build(layout: Layout, style: DitherStyle, anchor: Camera, detailed: boolean) {
		this.layout = layout;
		this.cell = ditherCell(style.pixelSize, layout.dpr);
		this.detailed = detailed;

		const cols = Math.ceil((layout.width * layout.dpr) / this.cell);
		const rows = Math.ceil((layout.height * layout.dpr) / this.cell);
		if (cols !== this.cols || rows !== this.rows) {
			this.cols = cols;
			this.rows = rows;
			this.cover.canvas.width = this.out.canvas.width = cols;
			this.cover.canvas.height = this.out.canvas.height = rows;
			this.generation = -1;
		}

		this.frame = noiseFrame(layout, this.cell, anchor, style);
		this.coverageDirty = true;
	}

	/** (Re)makes this map's textures: on first use, after a resize, and after the context was lost and restored. */
	private ensureTextures() {
		const { gl, generation } = this.shared;
		if (this.generation === generation) return;

		if (this.coverTexture && !gl.isContextLost()) {
			gl.deleteTexture(this.coverTexture);
			gl.deleteTexture(this.blurTexture);
			gl.deleteFramebuffer(this.framebuffer);
		}
		this.coverTexture = texture(gl);
		this.blurTexture = texture(gl);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.cols, this.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		this.framebuffer = gl.createFramebuffer()!;
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.blurTexture, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);

		this.generation = generation;
		this.coverageDirty = true;
	}

	draw(ctx: CanvasRenderingContext2D, time: number, style: DitherStyle, force: boolean) {
		const { cols, rows, shared } = this;
		if (!this.layout || cols === 0) return;

		if (!shared.lost) {
			const { gl } = shared;
			this.ensureTextures();

			const radius = Math.round(style.blur);
			const key = styleKey(style);
			let shade = force || key !== this.key || style.noiseSpeed > 0;

			shared.fit(cols, rows);
			gl.viewport(0, 0, cols, rows);
			gl.disable(gl.BLEND);

			if (this.coverageDirty || radius !== this.blurRadius) {
				if (this.coverageDirty) {
					drawLandCoverage(this.cover.ctx, cols, rows, this.layout, this.cell, this.detailed);
					gl.activeTexture(gl.TEXTURE0);
					gl.bindTexture(gl.TEXTURE_2D, this.coverTexture);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.cover.canvas);
				}

				gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
				gl.useProgram(shared.across.p);
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, this.coverTexture);
				gl.uniform1i(shared.across.at("uCover"), 0);
				gl.uniform1i(shared.across.at("uRadius"), radius);
				gl.uniform1i(shared.across.at("uCols"), cols);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);

				this.coverageDirty = false;
				this.blurRadius = radius;
				shade = true;
			}

			if (shade) {
				this.shade(time, style, radius);
				this.key = key;
				// The shared buffer is the next map's as soon as this returns: keep the result. A viewport at the origin is the
				// bottom of the buffer, which is the top of it as the 2D canvas sees it upside down.
				const out = this.out.ctx;
				out.clearRect(0, 0, cols, rows);
				out.drawImage(shared.canvas, 0, shared.canvas.height - rows, cols, rows, 0, 0, cols, rows);
			}
		}

		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(this.out.canvas, 0, 0, cols * this.cell, rows * this.cell);
	}

	private shade(time: number, style: DitherStyle, radius: number) {
		const { cols, rows, shared, frame } = this;
		const { gl, dither } = shared;

		if (this.matrixSize !== style.bayer) {
			this.matrix.fill(0);
			this.matrix.set(bayerMatrix(style.bayer));
			this.matrixSize = style.bayer;
		}

		const [r, g, b] = hexToRgb(style.landColor);
		const { landBase, landSwing, seaSwing } = toneOf(style);

		gl.useProgram(dither.p);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.blurTexture);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, shared.noise);

		gl.uniform1i(dither.at("uBlurred"), 0);
		gl.uniform1i(dither.at("uNoise"), 1);
		gl.uniform2i(dither.at("uSize"), cols, rows);
		gl.uniform1i(dither.at("uRadius"), radius);
		gl.uniform1i(dither.at("uN"), style.bayer);
		gl.uniform1fv(dither.at("uBayer[0]"), this.matrix);
		gl.uniform1f(dither.at("uLevels"), style.bayer * style.bayer);
		gl.uniform1f(dither.at("uStep"), frame.step);
		gl.uniform1f(dither.at("uZoom"), frame.zoom);
		gl.uniform2f(dither.at("uWorldOffset"), frame.offset[0], frame.offset[1]);
		gl.uniform1f(dither.at("uDrift"), time * style.noiseSpeed * 6);
		gl.uniform3f(dither.at("uColor"), r / 255, g / 255, b / 255);
		gl.uniform1f(dither.at("uAlpha"), style.landAlpha);
		gl.uniform1f(dither.at("uLandBase"), landBase);
		gl.uniform1f(dither.at("uLandSwing"), landSwing);
		gl.uniform1f(dither.at("uSeaSwing"), seaSwing);

		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	dispose() {
		const { gl } = this.shared;
		if (gl.isContextLost() || this.generation !== this.shared.generation) return;
		gl.deleteTexture(this.coverTexture);
		gl.deleteTexture(this.blurTexture);
		gl.deleteFramebuffer(this.framebuffer);
		this.coverTexture = this.blurTexture = this.framebuffer = null;
	}
}
