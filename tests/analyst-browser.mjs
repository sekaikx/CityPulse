import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4272, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  p.setDefaultTimeout(50000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(server.resolvedUrls.local[0]);
  await p.locator(".marker.cut").waitFor();
  await p
    .locator(".provider")
    .filter({ hasText: /NVIDIA|Local/ })
    .waitFor();
  await p.waitForTimeout(2800);
  const snap = async (name) => {
    if (process.env.CAPTURE_DIR)
      await p.screenshot({
        path: process.env.CAPTURE_DIR + "/" + name + ".png",
      });
  };
  console.log("Integration", await p.locator(".provider").innerText());
  await snap("workspace");
  await click("Compare bridges");
  await p.locator(".rank").first().waitFor();
  assert.equal(await p.locator(".rank").count(), 3);
  console.log(await p.locator(".ranking").innerText());
  await p.locator(".rank").filter({ hasText: "Lambeth Bridge" }).click();
  await p.waitForTimeout(1000);
  await snap("compare");
  await click("Apply preview");
  assert.equal(await p.locator(".impact strong").innerText(), "No change");
  await click("Reset to example");
  if (!process.env.LIVE_NIM)
    await p.route("**/api/analyst", (r) =>
      r.fulfill({
        json: {
          intent: {
            action: "access",
            start: "",
            end: "",
            base: "current",
            close: ["Lambeth Bridge"],
            reopen: [],
            radius: 250,
          },
        },
      }),
    );
  await p
    .getByLabel("Ask CityPulse")
    .fill(
      "Which hospitals take longer to reach if I also close Lambeth Bridge?",
    );
  await click("Run analysis");
  await p.locator(".reading, .problem").first().waitFor();
  console.log("Question", await p.locator(".analyst").innerText());
  await p.waitForTimeout(1300);
  await snap("answer");
  assert.match(
    await p.locator(".cutnames").innerText(),
    /Westminster Bridge, Lambeth Bridge/,
  );
  assert.match(await p.locator(".reading").innerText(), /57s/);
  await click("Apply preview");
  assert.equal(await p.locator(".cutrow").count(), 2);
  await p.route("**/api/analyst", (r) =>
    r.fulfill({ status: 429, json: { error: "Rate limit. Please retry." } }),
  );
  await p.getByLabel("Ask CityPulse").fill("Try another query");
  await click("Run analysis");
  await p.locator(".problem").waitFor();
  await click("Back to scenario");
  assert.equal(await p.locator(".cutrow").count(), 2);
  await p.setViewportSize({ width: 390, height: 844 });
  await click("Reset to example");
  await p.getByLabel("Ask CityPulse").fill("");
  await p.waitForTimeout(4400);
  await snap("phone");
  assert.equal(await p.locator("body").evaluate((el) => el.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log("Analyst checks passed");
} finally {
  await browser?.close();
  await server.close();
}
