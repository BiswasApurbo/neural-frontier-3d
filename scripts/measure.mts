/**
 * Measures the production build, one route at a time so timings do not disturb each other.
 *
 *   npm run build && npx next start -p 4330
 *   npx tsx scripts/measure.mts http://localhost:4330 docs/measurements/after.json
 *
 * For each route: compressed JavaScript downloaded with the 3D view and with the flat view, frame rate and CPU time per
 * frame while the module runs, frames drawn while nothing moves, and scene size.
 * The phone profile is a phone-size screen with three pixels per point on this same computer, not a real phone.
 * Chrome's processor slowdown is not used: it hardly touches work this short, so its numbers would mislead.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium } from "@playwright/test";
import { modules } from "../src/content/modules";

const [base, out] = process.argv.slice(2);
const routes = ["/", ...modules.map((m) => `/learn/${m.slug}`)];
const profiles = {
  desktop: { page: { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 } },
  phone: { page: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
};
const RUN_MS = 2200;
const IDLE_MS = 800;

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal"] });
const rows: Record<string, unknown>[] = [];
let gpu = "";
/** Compressed bytes of every script a page downloads. Sizes do not depend on timing, so these run together. */
async function scripts(url: string) {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  if (!url.endsWith("view=2d")) await page.waitForFunction(() => window.__nf3d);
  const bytes = await page.evaluate(() =>
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
      .filter((r) => new URL(r.name).pathname.endsWith(".js"))
      .reduce((n, r) => n + r.encodedBodySize, 0),
  );
  await page.close();
  return Number((bytes / 1024).toFixed(1));
}
const sizes = new Map<string, { jsKB: number; jsFlatKB: number }>();
for (let i = 0; i < routes.length; i += 3)
  await Promise.all(
    routes.slice(i, i + 3).map(async (r) =>
      sizes.set(r, { jsKB: await scripts(base + r), jsFlatKB: await scripts(`${base}${r}?view=2d`) }),
    ),
  );

for (const [profile, p] of Object.entries(profiles))
  for (const route of routes) {
    const page = await browser.newPage(p.page);
    // tsx wraps named functions in a helper that does not exist inside the page.
    await page.addInitScript("globalThis.__name = (f) => f");
    await page.goto(base + route, { waitUntil: "load" });
    await page.waitForFunction(() => window.__nf3d);
    await page.waitForTimeout(1300);

    /** Counts drawn frames, and samples the engine's own CPU timing once a second. */
    const sample = (ms: number) =>
      page.evaluate(async (ms) => {
        const { stats } = window.__nf3d!;
        const [f0, t0] = [stats.frames, performance.now()];
        const cpu: number[] = [];
        let screen = 0;
        let alive = true;
        const tick = () => {
          screen++;
          if (alive) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        while (performance.now() - t0 < ms) {
          await new Promise((r) => setTimeout(r, 250));
          if (stats.cpuMs > 0) cpu.push(stats.cpuMs);
        }
        alive = false;
        const s = (performance.now() - t0) / 1000;
        return {
          drawn: (stats.frames - f0) / s,
          page: screen / s,
          cpuMs: cpu.reduce((a, b) => a + b, 0) / (cpu.length || 1),
          draws: stats.drawCalls,
          triangles: stats.triangles,
        };
      }, ms);

    const idle = await sample(IDLE_MS);
    const play = page.getByRole("button", { name: "Play", exact: true });
    if (await play.count()) await play.click();
    // Turning the camera keeps the scene drawing even where the algorithm pauses between steps.
    const box = (await page.getByTestId("viewport").boundingBox())!;
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height * 0.6];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    const turning = (async () => {
      for (let t = 0; t < RUN_MS - 100; t += 50) {
        await page.mouse.move(cx + Math.sin(t / 400) * 90, cy);
        await page.waitForTimeout(40);
      }
    })();
    const busy = await sample(RUN_MS);
    await turning;
    await page.mouse.up();
    gpu ||= await page.evaluate(() => {
      const gl = window.__nf3d!.engine.renderer.getContext();
      return String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")!.UNMASKED_RENDERER_WEBGL));
    });
    const row = {
      profile, route,
      ...sizes.get(route)!,
      fps: Number(busy.page.toFixed(1)),
      cpuMs: Number(busy.cpuMs.toFixed(2)),
      idleFramesPerSecond: Number(idle.drawn.toFixed(1)),
      drawCalls: busy.draws,
      triangles: busy.triangles,
    };
    rows.push(row);
    console.log(Object.values(row).join("\t"));
    await page.close();
  }
await browser.close();
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ gpu, runMs: RUN_MS, rows }, null, 2) + "\n");
}
