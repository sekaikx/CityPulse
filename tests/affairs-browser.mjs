import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = process.env.WORLD_URL || "http://127.0.0.1:5173/";
const btn = (name) => page.getByRole("button", { name, exact: true }).first();
const layer = (k) =>
  page.locator(".filters button").filter({ hasText: k }).first().click();
const capture = async (name) => {
  if (process.env.CAPTURE_DIR)
    await page.screenshot({
      path: process.env.CAPTURE_DIR + "/" + name + ".png",
    });
};
const ready = async () =>
  page
    .locator(".sourceBtn")
    .filter({ hasText: /feeds online/ })
    .waitFor({ timeout: 80000 });
try {
  await page.goto(base + "?view=affairs");
  await ready();
  console.log(
    await page.locator(".sourceBtn").innerText(),
    await page.locator(".filters").innerText(),
  );
  await page.locator(".ticker button").first().waitFor();
  await capture("unifiedMap");
  await page.locator('.worldMark[aria-label*="reports near"]').first().click();
  assert.ok((await page.locator(".eventRow").count()) >= 2);
  await page.locator(".scope button").first().click();
  await layer("News");
  await page.locator(".saveMark").first().click();
  await page.locator(".pickBrief").first().click();
  await layer("Trade");
  await btn("Via Suez").click();
  assert.equal(await page.locator(".eventRow").count(), 5);
  await capture("tradeMap");
  await page.locator(".pickBrief").first().click();
  await page.locator(".rowOpen").first().click();
  await page.locator(".history").waitFor();
  await page.locator(".back").click();
  await layer("Markets");
  await page.locator(".ticker button").first().click();
  await page.locator(".series").waitFor();
  await page.getByRole("button", { name: /Create brief/ }).click();
  const download = page.waitForEvent("download");
  await btn("Download brief").click();
  const notes = await readFile(await (await download).path(), "utf8");
  assert.match(notes, /PortWatch/);
  assert.match(notes, /BBC World|UN News|The Guardian/);
  await btn("Close").click();
  await btn("Clear selection").click();
  await layer("All");
  await btn("Map layers").click();
  await page
    .locator(".layerGrid button")
    .filter({ hasText: "Earthquake" })
    .click();
  await btn("View map").click();
  assert.equal(await page.locator('[data-kind="Earthquake"]').count(), 0);
  await page.reload();
  await ready();
  await page.locator("nav button").nth(2).click();
  assert.equal(await page.locator(".eventRow").count(), 1);
  await btn("Monitor").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".ticker").waitFor();
  await capture("unifiedMobile");
  assert.ok(await page.locator(".world").evaluate((e) => e.scrollWidth <= 390));
  // Exercise a publisher revision without depending on the time of the next real headline.
  await page.route("**/api/affairs/news", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const feed = body.find((s) => s.data.length);
    feed.data[0].title += " (updated)";
    await route.fulfill({ response, json: body });
  });
  await btn("Refresh feeds").click();
  await ready();
  await page.locator(".scope button").filter({ hasText: "updated" }).click();
  await page
    .locator(".rowBody")
    .filter({ hasText: "(updated)" })
    .first()
    .waitFor();
  await btn("Mark read").click();
  assert.equal(await page.locator(".newFlag").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Unified map checks passed");
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(0, 500));
  throw e;
} finally {
  await browser.close();
}
