import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
const server = process.env.CITY_URL
  ? null
  : await preview({
      preview: { host: "127.0.0.1", port: 4274, strictPort: true },
    });
const root = process.env.CITY_URL || server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
p.setDefaultTimeout(24000);
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
p.on("response", (r) => {
  if (r.url().includes("digitraffic")) console.log(r.url(), r.status());
});
const snap = async (name, t = 700) => {
  if (process.env.CAPTURE_DIR) {
    await p.waitForTimeout(t);
    await p.screenshot({ path: process.env.CAPTURE_DIR + "/" + name + ".png" });
  }
};
const click = (name) =>
  p.getByRole("button", { name, exact: true }).first().click();
try {
  const mockDrive = process.env.TEST_DRIVE === "1";
  const requests = [];
  if (mockDrive)
    await p.route("**/api/drive", (r) => {
      if (r.request().method() === "GET")
        return r.fulfill({ json: { configured: true } });
      requests.push(r.request().postDataJSON());
      return r.fulfill({
        json: {
          seconds: 1080,
          freeFlow: 900,
          meters: 9000,
          delay: 180,
          checked: Date.now(),
        },
      });
    });
  await p.goto(root+"?area=london");
  await p.locator(".journeyTime").waitFor();
  await p.locator(".live:not(.pending)").waitFor();
  console.log("London", (await p.locator("article").innerText()).slice(0, 330));
  await snap("wider", 3300);
  if (mockDrive) {
    const initial = await p.locator(".journeyTime").innerText();
    await click("Check live drive");
    await p.locator(".liveTime").waitFor();
    assert.match(await p.locator(".liveTime").innerText(), /30 km\/h/);
    assert.equal(requests.length, 1);
    assert.deepEqual(Object.keys(requests[0]).sort(), ["end", "start"]);
    assert.equal(await p.locator(".journeyTime").innerText(), initial);
  }
  await click("How to use WorldSignal");
  await snap("guide");
  await p.getByText("Choose a trip", { exact: true }).click();
  await p.getByLabel("Search start").fill("Heathrow Terminal 5");
  await p.locator(".results button").first().click();
  await p.getByLabel("Search end").fill("Canary Wharf");
  await p.locator(".results button").first().click();
  await p.locator(".journeyTime").waitFor();
  assert.equal(await p.locator(".cutrow").count(), 0);
  console.log("London cross-city", await p.locator(".verdict").innerText());
  assert.equal(await p.locator(".liveTime").count(), 0);
  await snap("cross", 2000);
  await p.getByLabel("Change area").selectOption("helsinki");
  await p.waitForURL("**/?area=helsinki");
  await p.locator(".journeyTime").waitFor();
  await p.locator(".live:not(.pending)").waitFor();
  console.log(
    "Helsinki",
    (await p.locator("article").innerText()).slice(0, 620),
  );
  await snap("helsinki", 2700);
  await click("Traffic");
  await snap("traffic", 1800);
  const count = await p.locator(".speedRow").count();
  console.log("Fresh readings", count);
  if (process.env.LIVE_SPEEDS) assert.ok(count > 0);
  if (count) {
    await p.locator(".speedRow").first().click();
    await p.locator(".speedActive").first().waitFor();
    await snap("sensor", 1300);
    if (await p.locator(".sensorDetail .secondary").count()) {
      await p.locator(".sensorDetail .secondary").click();
      await p.locator(".previewResult").waitFor();
      await click("Cancel");
      await click("Traffic");
    }
    await p.getByLabel("Find a sensor").fill("no such road zz");
    assert.equal(await p.locator(".speedRow").count(), 0);
    await p.getByLabel("Find a sensor").fill("");
  }
  await click("Back to trip");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(1000);
  await snap("helphone", 1300);
  await p.locator(".marker.start").waitFor();
  for (const marker of [".marker.start", ".marker.end"]) {
    const box = await p.locator(marker).boundingBox();
    assert.ok(
      box.x > 0 && box.x + box.width < 390 && box.y > 90 && box.y < 410,
      "Pin outside mobile map",
    );
  }
  await click("How to use WorldSignal");
  await snap("guidephone");
  await click("Close");
  assert.equal(await p.locator("body").evaluate((n) => n.scrollWidth), 390);
  await p.route("https://tie.digitraffic.fi/**", (r) => r.abort());
  await click("Traffic");
  await click("Refresh speeds");
  await p.getByText(/Speed feed unavailable/).waitFor();
  assert.equal(await p.locator(".speedRow").count(), 0);
  await p.locator(".speedDot").first().waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log("Regional checks passed");
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(0, 420));
  throw e;
} finally {
  await browser.close();
  await server?.close();
}
