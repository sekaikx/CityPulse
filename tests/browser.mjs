import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4271, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const nav = (name) =>
    page.locator("nav button").filter({ hasText: name }).click();
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".marker.cut").waitFor();
  await page.locator(".live:not(.pending)").waitFor();
  await page.waitForTimeout(2800);
  console.log(
    "TfL status",
    await page.locator(".live").innerText(),
    "markers",
    await page.locator(".marker.report").count(),
  );
  const rect = await page.locator(".maplibregl-canvas").boundingBox();
  assert.ok(rect?.width > 600 && rect.height > 450);
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE });
  await click("Clear all");
  assert.equal(await page.locator(".impact strong").innerText(), "No change");
  await click("Add closure");
  await page.getByLabel("Find road to close").fill("westminster bridge");
  await page
    .locator(".results button")
    .filter({ hasText: /^Westminster Bridge$/ })
    .click();
  await click("Apply closure");
  assert.match(await page.locator(".impact strong").innerText(), /^\+/);
  await click("Save scenario");
  await page.getByLabel("Scenario name").fill("Bridge test");
  await page.locator("dialog form button").click();
  await click("Swap");
  await nav("Saved");
  await page.locator(".saved .entry").click();
  assert.equal(
    await page.locator(".endpoint.start button").first().innerText(),
    "London Victoria",
  );
  const download = page.waitForEvent("download");
  await click("Export");
  assert.match((await download).suggestedFilename(), /geojson$/);
  await nav("Access");
  await page.locator("article .entry").first().waitFor();
  console.log("Hospital sites", await page.locator("article .entry").count());
  await page.locator("article .entry").first().click();
  await click("Reset to example");
  await nav("Disruptions");
  if (await page.locator("article .entry").count()) {
    await page.locator("article .entry").first().click();
    await page.locator(".reportDetail").waitFor();
  }
  await nav("Scenario");
  await page.locator(".endpoint.end button").first().click();
  await page.getByLabel("Search end").fill("Trafalgar Square");
  await page.locator(".results button").first().click();
  assert.match(
    await page.locator(".endpoint.end").innerText(),
    /Trafalgar Square/,
  );
  await page.route("https://api.tfl.gov.uk/**", (r) => r.abort());
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator(".live.error").waitFor();
  await page.locator(".marker.cut").waitFor();
  await page
    .locator(".credits span")
    .filter({ hasText: "Local streets" })
    .waitFor({ state: "attached" });
  await page.waitForTimeout(2200);
  assert.equal(await page.locator("body").evaluate((b) => b.scrollWidth), 390);
  await click("Hide panel");
  await click("Show Scenario");
  await nav("Saved");
  await page.locator(".saved .entry").click();
  assert.deepEqual(errors, []);
  console.log(
    "Passed map, saved state, route changes, report panel, mobile and offline fallback.",
  );
} finally {
  await browser?.close();
  await server.close();
}
