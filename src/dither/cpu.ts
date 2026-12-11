import { hexToRgb } from "../color";
import type { Camera, Layout } from "../geo";
import { drawLandCoverage } from "../land";
import { styleKey, type DitherStyle } from "../style";
import { bayerMatrix, ditherCell } from "./bayer";
import { noiseFrame, toneOf, type NoiseFrame } from "./frame";
import { NOISE_SIZE, sharedNoise } from "./noise";
import { canvas2d, type DitherRenderer } from "./renderer";

/**
 * Box blur in place, edge pixels clamped. Two passes of radius r are the same triangle kernel the GPU blur uses.
 * The loops are plain adds (clamping only at row ends, a running sum per column down): it's the heaviest part of a build.
 */
export const boxBlur = (data: Float32Array, w: number, h: number, radius: number, temp = new Float32Array(data.length)) => {
	if (radius < 1) return;

	const sums = new Float64Array(w);
	const span = radius * 2 + 1;
	const inv = 1 / span;
	const last = w - 1;

	for (let pass = 0; pass < 2; pass++) {
		for (let y = 0; y < h; y++) {
			const row = y * w;
			let sum = 0;
			for (let i = -radius; i <= radius; i++) sum += data[row + Math.min(last, Math.max(0, i))];

			let x = 0;
			for (; x <= radius && x <= last; x++) {
				temp[row + x] = sum * inv;
				sum += data[row + Math.min(last, x + radius + 1)] - data[row + Math.max(0, x - radius)];
			}
			for (; x < w - radius - 1; x++) {
				temp[row + x] = sum * inv;
				sum += data[row + x + radius + 1] - data[row + x - radius];
			}
			for (; x < w; x++) {
				temp[row + x] = sum * inv;
				sum += data[row + Math.min(last, x + radius + 1)] - data[row + Math.max(0, x - radius)];
			}
		}

		sums.fill(0);
		for (let i = -radius; i <= radius; i++) {
			const row = Math.min(h - 1, Math.max(0, i)) * w;
			for (let x = 0; x < w; x++) sums[x] += temp[row + x];
		}
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = 0; x < w; x++) data[row + x] = sums[x] * inv;

			const add = Math.min(h - 1, y + radius + 1) * w;
			const remove = Math.max(0, y - radius) * w;
			for (let x = 0; x < w; x++) sums[x] += temp[add + x] - temp[remove + x];
		}
	}
};

/**
 * The same dither on the CPU, for machines without WebGL 2: the shader's arithmetic, pixel by pixel. Fine for a still
 * map; drifting noise is redrawn at most 30 times a second.
 */
export class CpuDitherRenderer implements DitherRenderer {
	readonly kind = "cpu";

	private cover = canvas2d(1, 1, true);
	private out = canvas2d();
	private image: ImageData | null = null;
	private land = new Float32Array(0);
	private temp = new Float32Array(0);

	private cols = 0;
	private rows = 0;
	private cell = 1;
	private layout: Layout | null = null;
	private detailed = false;
	private frame: NoiseFrame = { zoom: 1, offset: [0, 0], step: 1 };

	private coverageDirty = true;
	private blurRadius = -1;
	private key = "";
	private lastShade = -Infinity;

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
			this.image = this.out.ctx.createImageData(cols, rows);
			this.land = new Float32Array(cols * rows);
			this.temp = new Float32Array(cols * rows);
		}

		this.frame = noiseFrame(layout, this.cell, anchor, style);
		this.coverageDirty = true;
	}

	draw(ctx: CanvasRenderingContext2D, time: number, style: DitherStyle, force: boolean) {
		const { cols, rows } = this;
		if (!this.layout || !this.image) return;

		const radius = Math.round(style.blur);
		const key = styleKey(style);
		let shade = force || key !== this.key || (style.noiseSpeed > 0 && time - this.lastShade > 1 / 30);

		if (this.coverageDirty || radius !== this.blurRadius) {
			drawLandCoverage(this.cover.ctx, cols, rows, this.layout, this.cell, this.detailed);
			const pixels = this.cover.ctx.getImageData(0, 0, cols, rows).data;
			for (let i = 0; i < this.land.length; i++) this.land[i] = pixels[i * 4] / 255;
			boxBlur(this.land, cols, rows, radius, this.temp);
			this.coverageDirty = false;
			this.blurRadius = radius;
			shade = true;
		}

		if (shade) {
			this.shade(time, style);
			this.key = key;
			this.lastShade = time;
		}

		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(this.out.canvas, 0, 0, cols * this.cell, rows * this.cell);
	}

	private shade(time: number, style: DitherStyle) {
		const { cols, rows, land, frame } = this;
		const noise = sharedNoise();
		const n = style.bayer;
		const matrix = bayerMatrix(n);
		const levels = n * n;
		const mask = n - 1;

		const pixels = new Uint32Array(this.image!.data.buffer);
		const [r, g, b] = hexToRgb(style.landColor);
		const on = ((Math.round(style.landAlpha * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
		const { landBase, landSwing, seaSwing } = toneOf(style);

		const { zoom, offset, step } = frame;
		const drift = time * style.noiseSpeed * 6;
		const level = Math.log2(Math.max(zoom, 1));
		const whole = Math.floor(level);
		const blend = level - whole;
		const scale = 2 ** whole;
		const norm = 1 / Math.sqrt((1 - blend) * (1 - blend) + blend * blend);
		const wrap = NOISE_SIZE - 1;

		const noiseAt = (px: number, py: number) =>
			noise[(Math.floor(py * step + drift * 0.6) & wrap) * NOISE_SIZE + (Math.floor(px * step + drift) & wrap)];

		for (let y = 0; y < rows; y++) {
			const wy = (y - rows / 2) / zoom + offset[1] + rows / 2;
			const matrixRow = (y & mask) * n;
			let i = y * cols;

			for (let x = 0; x < cols; x++, i++) {
				const wx = (x - cols / 2) / zoom + offset[0] + cols / 2;
				const fine = noiseAt(wx * scale, wy * scale);
				const finer = noiseAt(wx * scale * 2, wy * scale * 2);
				const value = 0.5 + (fine + (finer - fine) * blend - 0.5) * norm;

				const coverage = land[i];
				const tone = seaSwing * value * (1 - coverage) + (landBase + landSwing * value) * coverage;
				pixels[i] = tone > (matrix[matrixRow + (x & mask)] + 0.5) / levels ? on : 0;
			}
		}

		this.out.ctx.putImageData(this.image!, 0, 0);
	}

	dispose() {}
}
