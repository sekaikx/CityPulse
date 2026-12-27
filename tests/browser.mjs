import { readFile } from "node:fs/promises";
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
  const url =
    (process.env.STATIC_URL || server.resolvedUrls.local[0]) + "?area=central";
  await page
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write", "geolocation"]);
  await page.context().setGeolocation({ longitude: -0.139, latitude: 51.501 });
  const providerRequests = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/api/analyst")) providerRequests.push(req.method());
  });
  await page.goto(url);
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
  const estimate = async () => page.locator(".journeyTime strong").innerText();
  assert.equal(await estimate(), "8m 03s");
  await click("Usual");
  await page.locator(".marker.cut").waitFor({ state: "detached" });
  await click("Both");
  await click("Clear all");
  assert.equal(await estimate(), "7m 03s");
  await click("Add closure");
  await page.getByLabel("Find road to close").fill("Westminster Bridge");
  await page
    .locator('.results button[aria-label="Westminster Bridge"]')
    .first()
    .click();
  assert.match(await page.locator(".previewResult").innerText(), /1m 00s/);
  await click("Apply closure");
  await click("Test roads");
  await page.getByText("Test complete", { exact: true }).waitFor();
  assert.match(await page.locator(".scan").innerText(), /57s/);
  await click("Lambeth Bridge");
  await click("Apply closure");
  assert.equal(await page.locator(".cutrow").count(), 2);
  await click("Undo");
  assert.equal(await page.locator(".cutrow").count(), 1);
  await click("Compare routes");
  await page.locator(".options button").nth(1).click();
  const backup = await estimate();
  assert.notEqual(backup, "8m 03s");
  await click("Save trip");
  await page.getByLabel("Trip name").fill("Bridge test");
  await page.locator("dialog form button").click();
  await click("Swap");
  await nav("Saved");
  await page.locator(".saved .entry").click();
  assert.equal(
    await page.locator(".stop.start b").innerText(),
    "London Victoria",
  );
  assert.equal(await estimate(), backup);
  await click("Share & export");
  const download = async (name) => {
    const wait = page.waitForEvent("download");
    await page.getByText(name, { exact: true }).click();
    return readFile(await (await wait).path(), "utf8");
  };
  const report = await download("Download trip report");
  assert.ok(report.includes(backup) && report.includes("Selected backup"));
  const geo = JSON.parse(await download("Export GeoJSON"));
  assert.equal(geo.features[1].properties.scenario, "backup");
  await page.getByText("Copy trip link").click();
  await page.getByText("Copied link").waitFor();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(link.startsWith(url + "#trip="));
  await click("Close");
  await click("Reset to example");
  await page.goto(link);
  await page.getByText("Backup route", { exact: true }).waitFor();
  assert.equal(await estimate(), backup);
  await page.reload();
  await page.getByText("Backup route", { exact: true }).waitFor();
  assert.equal(await estimate(), backup);
  await click("Reset to example");
  await nav("Analysis");
  if (process.env.STATIC_URL) {
    await page
      .getByText("Local only", { exact: true })
      .waitFor({ state: "attached" });
    assert.deepEqual(providerRequests, []);
    assert.equal(await page.getByLabel("Ask WorldSignal").count(), 0);
  }
  await click("Compare all hospital sites");
  await page.locator("article .entry").first().waitFor();
  assert.equal(await page.locator("article .entry").count(), 60);
  await page.locator("article .entry").first().click();
  await click("Reset to example");
  await nav("Disruptions");
  await page.locator(".live:not(.pending)").waitFor();
  await page
    .getByPlaceholder("Filter reports")
    .fill("never matched road abc123");
  assert.equal(await page.locator("article .entry").count(), 0);
  await page.getByPlaceholder("Filter reports").fill("");
  await page.getByLabel(/Within 250 m of my/).check();
  await page.getByLabel(/Within 250 m of my/).uncheck();
  if (await page.locator("article .entry").count()) {
    await page.locator("article .entry").first().click();
    await page.locator(".reportDetail .routeDistance").waitFor();
  }
  await nav("Trip planner");
  await click("New trip");
  await page.getByLabel("Search start").fill("London Victoria");
  await page.locator(".results button").first().click();
  await page.getByLabel("Search end").fill("Trafalgar Square");
  await page.getByLabel("Search end").press("Enter");
  assert.match(await page.locator(".stop.end").innerText(), /Trafalgar Square/);
  assert.equal(await page.locator(".cutrow").count(), 0);
  await click("Change start");
  await click("Use my location");
  await page.getByText("My location", { exact: true }).first().waitFor();
  await click("Change end");
  await page.getByLabel("Search end").fill("SW1A 1AA");
  if (!process.env.LIVE_POSTCODE)
    await page.route("https://api.postcodes.io/**", (r) =>
      r.fulfill({
        json: {
          result: {
            longitude: -0.1416,
            latitude: 51.501,
            postcode: "SW1A 1AA",
          },
        },
      }),
    );
  await click("Look up SW1A1AA");
  await page.locator(".stop.end b").filter({ hasText: "SW1A 1AA" }).waitFor();
  await click("Reset to example");
  await page.waitForTimeout(1200);
  await page
    .locator(".maplibregl-canvas")
    .click({ position: { x: rect.width * 0.49, y: rect.height * 0.51 } });
  await page.locator(".pinMenu").waitFor();
  await click("Back to trip");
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
  if (process.env.PHONE_CAPTURE)
    await page.screenshot({ path: process.env.PHONE_CAPTURE });
  await click("Hide panel");
  await click("Show trip");
  await nav("Saved");
  await page.locator(".saved .entry").click();
  assert.equal(await estimate(), backup);
  await click("Test roads");
  await page.getByText("Test complete").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Passed map, saved state, route changes, report panel, mobile and offline fallback.",
  );
} finally {
  await browser?.close();
  await server.close();
}
