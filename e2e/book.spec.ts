import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { modules } from "../src/content/modules";

/** Fails a test on any uncaught error or console error. */
const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(e.message));
      page.on("console", (m) => m.type() === "error" && !m.text().includes("Error creating WebGL context") && problems.push(m.text()));
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const view = (page: Page) => page.getByTestId("viewport");
const ready = async (page: Page, mode: "3d" | "2d" = "3d") => {
  await expect(view(page)).toHaveAttribute("data-mode", mode);
  if (mode === "3d") await page.waitForFunction(() => window.__nf3d);
};
const engine = (page: Page) =>
  page.evaluate(() => {
    const { engine: e, stats } = window.__nf3d!;
    return {
      frames: stats.frames,
      camera: e.camera.position.toArray(),
      target: e.controls.target.toArray(),
      far: e.controls.maxDistance,
      geometries: e.renderer.info.memory.geometries,
    };
  });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("home: every place is reachable as a link", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  for (const m of modules) await expect(page.locator(`main a[href="/learn/${m.slug}"]`).last()).toBeVisible();
});

for (const m of modules) {
  test.describe(m.slug, () => {
    const url = `/learn/${m.slug}`;

    test("lesson walks through, runs, and stays inside the page", async ({ page }) => {
      await page.goto(url);
      await ready(page);
      await expect(page).toHaveTitle(new RegExp(m.place));
      for (let i = 1; i <= m.steps; i++) {
        await expect(page.getByText(`${i}/${m.steps}`, { exact: true })).toBeVisible();
        const play = button(page, "Play");
        if (await play.isEnabled()) await play.click();
        await page.waitForTimeout(250);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(wide, "no sideways scrolling").toBeLessThanOrEqual(0);
        if (i < m.steps) await button(page, "Next").click();
      }
      await expect(button(page, "Take the quiz")).toBeVisible();
      const saved = await page.evaluate(() => localStorage.getItem("neural-frontier-3d:v1"));
      expect(JSON.parse(saved!).modules[m.slug].steps).toHaveLength(m.steps);
    });

    test("quiz explains each answer and saves the score", async ({ page }) => {
      await page.goto(url);
      await ready(page);
      await page.getByRole("tab", { name: "Quiz" }).click();
      const total = Number((await page.getByText(/Question 1 of/).textContent())!.match(/of (\d+)/)![1]);
      expect(total).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < total; i++) {
        await page.getByRole("group", { name: "Answers" }).getByRole("button").first().click();
        await expect(page.getByText(/^(Right|Not quite)\./)).toBeVisible();
        await page.getByRole("button", { name: /Next question|See my score/ }).click();
      }
      await expect(page.getByRole("heading", { name: new RegExp(`of ${total} right`) })).toBeVisible();
      await page.reload();
      await page.getByRole("tab", { name: "Quiz" }).click();
      await expect(page.getByText(/Your best so far/)).toBeVisible();
    });

    test("keyboard drives the scene and the camera cannot get lost", async ({ page }) => {
      await page.goto(url);
      await ready(page);
      await view(page).focus();
      for (const key of ["ArrowLeft", "ArrowUp", "-", "-", " ", "n", "w", "d", "Enter"]) await page.keyboard.press(key);
      for (let i = 0; i < 60; i++) await page.keyboard.press("-");
      await page.waitForTimeout(400);
      const e = await engine(page);
      for (const v of [...e.camera, ...e.target]) expect(Number.isFinite(v)).toBe(true);
      expect(Math.hypot(...e.camera.map((v, i) => v - e.target[i]))).toBeLessThanOrEqual(e.far + 0.1);
      const before = e.camera;
      await button(page, "Reset view of the camera").click();
      await page.waitForTimeout(900);
      expect((await engine(page)).camera).not.toEqual(before);
    });

    test("repeated resets do not leak GPU memory", async ({ page }) => {
      await page.goto(url);
      await ready(page);
      const cycle = async (n: number) => {
        for (let i = 0; i < n; i++) {
          const play = button(page, "Play");
          if ((await play.count()) && (await play.isEnabled())) await play.click();
          await page.waitForTimeout(40);
          await button(page, "Reset").click();
        }
        await page.waitForTimeout(300);
        return (await engine(page)).geometries;
      };
      const first = await cycle(6);
      expect(await cycle(20)).toBeLessThanOrEqual(first + 2);
    });

    test("the flat view runs the same module", async ({ page }) => {
      await page.goto(`${url}?view=2d`);
      await ready(page, "2d");
      const play = button(page, "Play");
      if (await play.isEnabled()) await play.click();
      await page.waitForTimeout(300);
      const painted = await view(page).locator("canvas").evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 400) if (d[i] > 0) n++;
        return n;
      });
      expect(painted).toBeGreaterThan(20);
    });

    test("passes automated accessibility checks on every tab", async ({ page }) => {
      await page.goto(url);
      await ready(page);
      for (const tab of ["Lesson", "Sandbox", "Quiz", "How it works"]) {
        await page.getByRole("tab", { name: tab }).click();
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${tab}: ${v.id} ${v.nodes[0].html}`)).toEqual([]);
      }
    });
  });
}

for (const path of ["/", "/glossary", "/progress"])
  test(`${path} passes automated accessibility checks`, async ({ page }) => {
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} ${v.nodes[0].html}`)).toEqual([]);
  });

test("without WebGL the book falls back to the flat view and says so", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith("webgl") ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  await page.goto("/learn/gradient-descent");
  await ready(page, "2d");
  await expect(page.getByText(/could not start 3D graphics/)).toBeVisible();
});

test("leaving a scene frees its renderer", async ({ page }) => {
  await page.goto("/learn/gradient-descent");
  await ready(page);
  await page.evaluate(() => ((window as unknown as { old: unknown }).old = window.__nf3d!.engine));
  await page.getByRole("link", { name: /back to the map/ }).click();
  await expect(page.getByRole("heading", { name: /Walk through/ })).toBeVisible();
  await ready(page);
  const left = await page.evaluate(() => {
    const old = (window as unknown as { old: NonNullable<typeof window.__nf3d>["engine"] }).old;
    return { ...old.renderer.info.memory, attached: document.contains(old.renderer.domElement) };
  });
  expect(left).toMatchObject({ geometries: 0, attached: false });
});

test("reduced movement and saved settings are respected", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/learn/gradient-descent");
  await ready(page);
  expect(await page.evaluate(() => window.__nf3d!.engine.reducedMotion)).toBe(true);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("dialog").getByText("Flat 2D", { exact: true }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await ready(page, "2d");
  await page.reload();
  await ready(page, "2d");
});

test("a shared link opens with the same setup", async ({ page }) => {
  await page.goto("/learn/gradient-descent#land=ravine&lr=0.35&m=0.8&x=1&y=1");
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await expect(page.getByRole("slider", { name: "Learning rate" })).toHaveValue("0.35");
  await expect(page.getByRole("radio", { name: "Narrow ravine" })).toBeChecked();
});

test("every internal link leads somewhere", async ({ page, request }) => {
  for (const path of ["/", "/glossary", "/progress"]) {
    await page.goto(path);
    const links = await page.locator("a[href^='/']").evaluateAll((a) => [...new Set(a.map((x) => x.getAttribute("href")!))]);
    for (const l of links) expect((await request.get(l)).status(), l).toBe(200);
  }
});
