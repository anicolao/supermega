import { chromium, webkit } from "@playwright/test";
import { preview } from "vite";
import { expect } from "./helpers/table.mjs";

// Exercise the generated HTML with the real first pair of screenshots.
const server = await preview({
  build: { outDir: ".firebase/tablet-review" },
  preview: { host: "127.0.0.1", port: 6197, strictPort: true },
});
try {
  const engine = process.env.TABLET_ENGINE || "chromium";
  const browser = await { chromium, webkit }[engine].launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 2800, height: 1600 },
    });
    page.setDefaultTimeout(2000);
    await page.goto("http://127.0.0.1:6197/");
    const fit = page.locator("#fit");
    const images = page.locator("#views img");
    const native = () =>
      images.evaluateAll(
        (list) =>
          list.length === 2 &&
          list.every(
            (img) =>
              img.naturalWidth > 0 &&
              img.width === img.naturalWidth &&
              img.height === img.naturalHeight,
          ),
      );
    await expect.poll(native).toBe(true);
    await expect(fit).toBeHidden();
    for (const viewport of [
      { width: 2800, height: 600 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(fit).toHaveText("Shrink to fit");
      await expect.poll(native).toBe(true);
      await fit.click();
      await expect
        .poll(() =>
          images.evaluateAll((list) =>
            list.every(
              (img) =>
                img.width < img.naturalWidth &&
                img.height < img.naturalHeight &&
                img.width <= innerWidth &&
                img.height <= innerHeight,
            ),
          ),
        )
        .toBe(true);
      await fit.click();
      await expect.poll(native).toBe(true);
    }
    await page.locator("#next").click();
    await page.reload();
    await expect(page.locator("#title")).toContainText("2. ");
    await expect.poll(native).toBe(true);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
