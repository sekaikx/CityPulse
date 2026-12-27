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
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(50000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const live = process.env.LIVE_NIM === "1";
  let failNext = false;
  // Mock only in the default test. LIVE_NIM=1 uses the actual server and provider.
  if (!live) {
    await page.route("**/api/analyst", async (route) => {
      if (route.request().method() === "GET")
        return route.fulfill({ json: { configured: true } });
      if (failNext)
        return route.fulfill({
          status: 429,
          json: { error: "Rate limit. Please retry." },
        });
      return route.fulfill({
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
      });
    });
  }
  const snap = async (name) => {
    if (process.env.CAPTURE_DIR)
      await page.screenshot({
        path: process.env.CAPTURE_DIR + "/" + name + ".png",
      });
  };
  await page.goto(server.resolvedUrls.local[0] + "?area=central");
  await click("Analysis");
  await page.getByRole("heading", { name: "Route analyst" }).waitFor();
  await page.locator(".provider").filter({ hasText: "NVIDIA NIM" }).waitFor();
  await page.waitForTimeout(2100);
  await snap("workspace");

  // The bridge comparison is computed locally and needs no provider request.
  await click("Compare bridges");
  await page.locator(".rank").first().waitFor();
  assert.equal(await page.locator(".rank").count(), 3);
  await page.locator(".rank").filter({ hasText: "Lambeth Bridge" }).click();
  await page.waitForTimeout(1400);
  await snap("compare");
  await click("Apply preview");
  await click("Reset to example");
  await click("Analysis");

  await page
    .getByLabel("Ask WorldSignal")
    .fill(
      "Which hospitals take longer to reach if I also close Lambeth Bridge?",
    );
  await click("Run analysis");
  await page.locator(".reading, .problem").first().waitFor();
  assert.equal(
    await page.locator(".problem").count(),
    0,
    "Analysis failed: " + (await page.locator(".analyst").innerText()),
  );
  assert.match(await page.locator(".cutnames").innerText(), /Lambeth Bridge/);
  if (!live)
    assert.match(
      await page.locator(".cutnames").innerText(),
      /Westminster Bridge, Lambeth Bridge/,
    );
  await snap("answer");

  if (live) {
    console.log(
      "Live provider analysis:",
      await page.locator(".analyst .query").innerText(),
    );
  } else {
    // A failed request must retain the previous preview.
    failNext = true;
    await page.getByLabel("Ask WorldSignal").fill("Try another query");
    await click("Run analysis");
    await page.getByRole("alert").filter({ hasText: "Rate limit" }).waitFor();
    assert.match(await page.locator(".cutnames").innerText(), /Lambeth Bridge/);
  }
  await click("Apply preview");
  await page
    .getByRole("button", { name: "Trip planner", exact: true })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Analysis");
  await page.getByLabel("Ask WorldSignal").fill("");
  await snap("phone");
  assert.equal(
    await page.locator("body").evaluate((el) => el.scrollWidth),
    390,
  );
  assert.deepEqual(errors, []);
  console.log(
    live ? "Live analyst checks passed" : "Mocked analyst checks passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
