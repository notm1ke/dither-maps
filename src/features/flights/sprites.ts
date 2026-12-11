import { hexToRgb } from "../../color";

/** A plane seen from above, nose up. # is a lit pixel. Any sprite is rows of `#` and `.`, nose up, any width and height. */
export const PLANE_SPRITE = [
	"....#....",
	"....#....",
	"...###...",
	"...###...",
	".#######.",
	"#########",
	"....#....",
	"....#....",
	"...###...",
];

const DIRECTIONS = 16;

/** A pixel sprite at sixteen headings, each turned once (nearest pixel) and kept: turning a pixel sprite at draw time blurs it. */
export class PixelSprites {
	private sprites: HTMLCanvasElement[] = [];
	private key = "";
	private size = 0;

	constructor(private rows: string[] = PLANE_SPRITE) {}

	/** `pixel` is CSS pixels per sprite pixel. */
	build(color: string, pixel: number, dpr: number) {
		const px = Math.max(1, Math.round(pixel * dpr));
		const key = `${color}|${px}`;
		if (key === this.key) return;

		const height = this.rows.length;
		const width = Math.max(...this.rows.map((row) => row.length));
		// big enough for the sprite turned any way (its diagonal)
		const box = Math.ceil(Math.hypot(width, height));
		this.key = key;
		this.size = box * px;
		const [r, g, b] = hexToRgb(color);

		this.sprites = Array.from({ length: DIRECTIONS }, (_, direction) => {
			const angle = (direction / DIRECTIONS) * Math.PI * 2;
			const cos = Math.cos(angle);
			const sin = Math.sin(angle);

			const canvas = document.createElement("canvas");
			canvas.width = canvas.height = this.size;
			const ctx = canvas.getContext("2d")!;
			ctx.fillStyle = `rgb(${r},${g},${b})`;

			const center = (box - 1) / 2;
			const sourceX = (width - 1) / 2;
			const sourceY = (height - 1) / 2;
			for (let y = 0; y < box; y++) {
				for (let x = 0; x < box; x++) {
					const dx = x - center;
					const dy = y - center;
					const sx = Math.round(dx * cos + dy * sin + sourceX);
					const sy = Math.round(-dx * sin + dy * cos + sourceY);
					if (this.rows[sy]?.[sx] === "#") ctx.fillRect(x * px, y * px, px, px);
				}
			}
			return canvas;
		});
	}

	/** (x, y) is the sprite's center in device pixels; `heading` is the direction it's moving on screen, in radians. */
	draw(ctx: CanvasRenderingContext2D, x: number, y: number, heading: number, alpha: number) {
		if (!this.sprites.length) return;
		// the sprite points up; the angle that turns up toward (vx, vy) is atan2(vx, -vy), which is `heading` shifted a quarter
		const turn = heading + Math.PI / 2;
		const direction = ((Math.round((turn / (Math.PI * 2)) * DIRECTIONS) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS;
		ctx.globalAlpha = alpha;
		ctx.drawImage(this.sprites[direction], Math.round(x - this.size / 2), Math.round(y - this.size / 2));
	}
}
