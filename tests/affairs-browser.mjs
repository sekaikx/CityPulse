import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = process.env.WORLD_URL || "http://127.0.0.1:5173/";
try {
  await page.goto(base + "?view=affairs");
  await page.locator(".headline").first().waitFor({ timeout: 45000 });
  await page.locator(".marketStrip button").first().waitFor({ timeout: 80000 });
  await page.locator(".passageCard").first().waitFor({ timeout: 45000 });
  if (process.env.CAPTURE_DIR)
    await page.screenshot({ path: process.env.CAPTURE_DIR + "/affairs.png" });
  await page.getByRole("button", { name: "Save story" }).first().click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  assert.equal(await page.locator(".headline").count(), 1);
  await page.getByRole("button", { name: "Conflict", exact: true }).click();
  assert.ok((await page.locator(".headline").count()) > 0);
  await page.getByRole("button", { name: "Trade routes", exact: true }).click();
  await page.locator(".passageMap").waitFor();
  await page.locator(".passageCard").first().click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.getByRole("button", { name: "Markets", exact: true }).click();
  assert.ok((await page.locator(".marketRow:not(.tableHead)").count()) > 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  assert.ok(
    await page.locator(".affairs").evaluate((e) => e.scrollWidth <= 390),
  );
  await page.getByRole("link", { name: "World map" }).click();
  await page.getByRole("heading", { name: "World monitor" }).waitFor();
  assert.deepEqual(errors, []);
  console.log("World affairs browser checks passed");
} finally {
  await browser.close();
}
