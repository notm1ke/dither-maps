// Screenshots the demo in headless Chromium (SwiftShader for WebGL 2) and checks the maps rendered. Usage: bun scripts/shoot.ts [url] [outdir]
import { chromium } from "playwright-core";

const url = process.argv[2] ?? "http://localhost:5199";
const out = process.argv[3] ?? ".";
const executablePath = process.env.CHROMIUM ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1134/chrome-mac/Chromium.app/Contents/MacOS/Chromium`;

const browser = await chromium.launch({ executablePath, args: process.platform === "darwin" ? ["--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

await page.goto(url);
await page.waitForFunction(() => Object.keys(window.maps ?? {}).length >= 6);
await page.waitForTimeout(2500);

const report = await page.evaluate(() =>
	Object.fromEntries(
		Object.entries(window.maps).map(([name, map]) => {
			const ctx = map.canvas.getContext("2d")!;
			const { data } = ctx.getImageData(0, 0, map.canvas.width, map.canvas.height);
			let lit = 0;
			for (let i = 3; i < data.length; i += 4) if (data[i] > 0) lit++;
			return [name, { renderer: map.rendererKind, camera: map.camera, size: [map.canvas.width, map.canvas.height], litShare: +(lit / (data.length / 4)).toFixed(3) }];
		}),
	),
);
console.log(JSON.stringify(report, null, 1));

// draw order follows the JSX, with one layer each (StrictMode mounts twice)
const order = () => page.evaluate(() => Object.fromEntries(Object.entries(window.maps).map(([name, map]) => [name, map.layers.map((l) => l.id).join(" < ")])));
console.log("layers", JSON.stringify(await order(), null, 1));
const rings = page.getByTestId("countries-gpu-rings");
await rings.scrollIntoViewIfNeeded();
await rings.click();
await page.waitForTimeout(100);
console.log("rings off:", (await order())["countries-gpu"]);
await rings.click();
await page.waitForTimeout(100);
console.log("rings on again:", (await order())["countries-gpu"]);

await page.screenshot({ path: `${out}/full.png`, fullPage: true });
await page.getByTestId("hero").screenshot({ path: `${out}/hero.png` });
await page.getByTestId("route").screenshot({ path: `${out}/route.png` });

// hover a country on both renderers, and compare their pixels
for (const r of ["gpu", "cpu"]) {
	const card = page.getByTestId(`countries-${r}`);
	await card.scrollIntoViewIfNeeded();
	const box = (await card.boundingBox())!;
	// roughly France at this view
	await page.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.62);
	await page.waitForTimeout(600);
	console.log(r, "tag:", await card.locator(".tag").innerText());
}
await page.getByTestId("countries-gpu").screenshot({ path: `${out}/countries-gpu.png` });
await page.getByTestId("countries-cpu").screenshot({ path: `${out}/countries-cpu.png` });

const diff = await page.evaluate(() => {
	const a = window.maps["countries-gpu"].canvas;
	const b = window.maps["countries-cpu"].canvas;
	const da = a.getContext("2d")!.getImageData(0, 0, a.width, a.height).data;
	const db = b.getContext("2d")!.getImageData(0, 0, b.width, b.height).data;
	let differ = 0;
	for (let i = 3; i < da.length; i += 4) if ((da[i] > 0) !== (db[i] > 0)) differ++;
	return { size: [a.width, a.height, b.width, b.height], differingShare: differ / (da.length / 4) };
});
console.log("gpu vs cpu", JSON.stringify(diff));

// drag the route map and zoom it
const route = page.getByTestId("route");
await route.scrollIntoViewIfNeeded();
const rb = (await route.boundingBox())!;
await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
await page.mouse.down();
await page.mouse.move(rb.x + rb.width / 2 + 200, rb.y + rb.height / 2 + 30, { steps: 8 });
await page.mouse.up();
await page.mouse.wheel(0, -600);
await page.waitForTimeout(400);
console.log("route camera after drag+zoom", JSON.stringify(await page.evaluate(() => window.maps.route.camera)));
await route.screenshot({ path: `${out}/route-zoomed.png` });

// a new trip: FitBounds flies to it, and the arcs draw in after
await page.getByRole("button", { name: "SFO → LHR" }).click();
await page.waitForTimeout(2500);
console.log("route camera for SFO → LHR", JSON.stringify(await page.evaluate(() => window.maps.route.camera)));
await route.screenshot({ path: `${out}/route-trip.png` });

// at rest (a still preset, nothing moving), the map stops drawing: its clock holds
await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
await page.mouse.move(rb.x + 5, rb.y + 5, { steps: 6 });
await page.waitForTimeout(800);
const before = await page.evaluate(() => window.maps.route.clock);
await page.waitForTimeout(1000);
const after = await page.evaluate(() => window.maps.route.clock);
console.log("route idle:", before === after, before, after);

for (const id of ["light", "retro"]) {
	await page.getByTestId(id).scrollIntoViewIfNeeded();
	// maps pause while out of view: let anything that was waiting (an arc drawing in) finish
	await page.waitForTimeout(1500);
	await page.getByTestId(id).screenshot({ path: `${out}/${id}.png` });
}
await page.getByTestId("static").screenshot({ path: `${out}/static.png` });
console.log("errors:", errors);
await browser.close();
