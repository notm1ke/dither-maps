export type BayerSize = 2 | 4 | 8;

/** The n×n ordered-dither threshold matrix, values 0 to n²-1, row by row. */
export const bayerMatrix = (n: BayerSize): Uint8Array => {
	let m = [[0]];
	for (let size = 1; size < n; size *= 2) {
		const next: number[][] = Array.from({ length: size * 2 }, () => new Array(size * 2).fill(0));
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const v = m[y][x] * 4;
				next[y][x] = v;
				next[y][x + size] = v + 2;
				next[y + size][x] = v + 3;
				next[y + size][x + size] = v + 1;
			}
		}
		m = next;
	}

	return Uint8Array.from(m.flat());
};

/** Device pixels per dither pixel. Anything drawn to line up with the dither (a highlight) needs the same number. */
export const ditherCell = (pixelSize: number, dpr: number) => Math.max(1, Math.round(pixelSize * dpr));
