import { chromium } from "playwright";
import { preview } from "vite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const server = process.env.WORLD_URL
  ? null
  : await preview({
      preview: { host: "127.0.0.1", port: 4275, strictPort: true },
    });
const url = process.env.WORLD_URL || server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const log = [];
p.on("pageerror", (e) => log.push(e.message));
p.on("console", (m) => {
  if (m.type() === "error" && /same key|not unique|TypeError/.test(m.text()))
    log.push(m.text());
});
p.setDefaultTimeout(35000);
const click = (name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const snap = async (name) => {
  if (process.env.CAPTURE_DIR)
    await p.screenshot({ path: process.env.CAPTURE_DIR + "/" + name + ".png" });
};
const loaded = async () => {
  await p
    .locator(".sourceBtn")
    .filter({ hasText: /feeds online/ })
    .waitFor();
  await p.locator(".eventRow").first().waitFor();
};
try {
  await p.goto(url);
  await loaded();
  console.log(
    "Feeds",
    await p.locator(".sourceBtn").innerText(),
    await p.locator(".filters").innerText(),
  );
  if (process.env.REQUIRE_ALL)
    assert.match(
      await p.locator(".sourceBtn").innerText(),
      process.env.STATIC_WORLD ? /^5 feeds/ : /^10 feeds/,
    );
  await snap("monitor");
  await p.setViewportSize({ width: 390, height: 844 });
  await snap("combinedPhone");
  await p.setViewportSize({ width: 1440, height: 900 });
  await click("24h");
  assert.equal(await p.locator(".bars button").count(), 24);
  await click("7d");
  await p.locator(".bars button").nth(3).click();
  await p.locator(".timeline .flexRow button").click();
  await p.locator(".filters button").filter({ hasText: "Earthquake" }).click();
  await p.locator(".eventRow .rowOpen").first().click();
  await p.locator(".detail .evidence a").first().waitFor();
  await snap("evidence");
  await p.locator(".detailBtns button").first().click();
  await p.locator(".back").click();
  await p.locator(".pickBrief").first().click();
  await p.locator(".pickBrief:not(.active)").first().click();
  assert.match(await p.locator(".selectionBar").innerText(), /2 of 8/);
  await p.getByRole("button", { name: /Create brief/ }).click();
  await p.locator("dialog").waitFor();
  if (process.env.LIVE_NIM) {
    await click("Summarize with NVIDIA");
    await p
      .locator(".digest,dialog [role=alert]")
      .first()
      .waitFor({ timeout: 46000 });
    if (await p.locator("dialog [role=alert]").count())
      throw Error(await p.locator("dialog [role=alert]").innerText());
    const digest = await p.locator(".digest").innerText();
    assert.match(digest, /\[1\]/);
    console.log("NVIDIA", digest.slice(0, 280));
    await snap("digest");
  }
  if (process.env.STATIC_WORLD)
    assert.equal(await p.getByText("Summarize with NVIDIA").count(), 0);
  const dl = p.waitForEvent("download");
  await click("Download brief");
  const text = await readFile(await (await dl).path(), "utf-8");
  assert.match(
    text,
    /https:\/\/(www.seismicportal.eu|earthquake.usgs.gov|www.gdacs.org|eonet.gsfc.nasa.gov)/,
  );
  await click("Close");
  await p.locator("nav button").nth(2).click();
  assert.equal(await p.locator(".eventList .eventRow").count(), 1);
  await p.reload();
  await loaded();
  await p.locator("nav button").nth(2).click();
  assert.equal(await p.locator(".eventList .eventRow").count(), 1);
  await click("Watchlist");
  await click("Choose countries");
  await p.getByPlaceholder("Search countries").fill("Japan");
  await click("Japan");
  await p.locator("dialog .whiteBtn").click();
  await p.locator(".watchTags").getByText("Japan").click();
  await p.getByRole("heading", { name: "Japan", exact: true }).waitFor();
  await click("Monitor");
  assert.equal(await p.locator(".country[data-code=AU]").count(), 1);
  await p.getByLabel("Filter reports").fill("zz-empty-test-name");
  assert.equal(await p.locator(".eventRow").count(), 0);
  await p.getByLabel("Filter reports").fill("");
  await click("Open guide");
  await click("Check sources");
  await p.locator(".feedLine").first().waitFor();
  await click("Close");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(600);
  await snap("monitorPhone");
  assert.ok(await p.locator(".world").evaluate((e) => e.scrollWidth <= 390));
  await p.evaluate(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) =>
      String(input).startsWith("https://") ||
      String(input).startsWith("/api/affairs/")
        ? Promise.reject(new TypeError("Network unavailable"))
        : original(input, init);
  });
  await click("Refresh feeds");
  await p
    .locator(".sourceBtn")
    .filter({ hasText: /0 of (5|10) feeds online/ })
    .waitFor();
  assert.match(await p.locator(".eventRow").first().innerText(), /Stale/);
  await p.locator('nav a[href="?area=london"]').click();
  await p.locator(".journeyTime").waitFor();
  assert.deepEqual(log, []);
  console.log("World monitor checks passed");
} catch (e) {
  console.log(
    log.slice(0, 4),
    (await p.locator("body").innerText()).slice(0, 360),
  );
  throw e;
} finally {
  await browser.close();
  await server?.close();
}
