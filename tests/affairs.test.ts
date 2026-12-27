import test from "node:test";
import assert from "node:assert/strict";
import { parseNews, parsePassages, parseMarket } from "../server/affairs.ts";

test("RSS headlines retain source and classify topics without article bodies", () => {
  const xml =
    "<rss><channel><item><title>Shipping talks after ceasefire</title><link>https://example.org/story</link><pubDate>Sun, 27 Dec 2026 10:00:00 GMT</pubDate><description>Long text</description></item><item><title>Unsafe</title><link>javascript:alert(1)</link><pubDate>Sun, 27 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>";
  const rows = parseNews(xml, "Publisher");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].conflict, true);
  assert.equal(rows[0].trade, true);
  assert.equal(rows[0].source, "Publisher");
  assert.equal("description" in rows[0], false);
  assert.throws(() => parseNews("<!DOCTYPE rss><rss/>", "Publisher"));
});
test("passage comparisons exclude the latest observation and handle zero baselines", () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({
    attributes: {
      portid: "a",
      portname: "Canal",
      date: "2026-12-" + String(i + 1).padStart(2, "0"),
      n_total: i === 8 ? 20 : 10,
    },
  }));
  const [p] = parsePassages({ features: rows });
  assert.equal(p.ships, 20);
  assert.equal(p.baseline, 10);
  assert.equal(p.change, 100);
  assert.equal(p.history[0].date, "2026-12-01");
  assert.equal(
    parsePassages({
      features: rows.map((r) => ({
        attributes: { ...r.attributes, n_total: 0 },
      })),
    })[0].change,
    null,
  );
  assert.throws(() => parsePassages({ error: "failed" }));
});
test("market snapshots validate prices and calculate change from prior close", () => {
  const q = parseMarket(
    {
      chart: {
        result: [
          {
            meta: {
              regularMarketPrice: 110,
              regularMarketTime: 100,
              currency: "USD",
            },
            indicators: { quote: [{ close: [100, 110] }] },
          },
        ],
      },
    },
    "ABC",
    "Example",
    "Stocks",
  );
  assert.equal(q.change, 10);
  assert.equal(q.time, 100000);
  assert.throws(() =>
    parseMarket({ chart: { result: [] } }, "ABC", "Example", "Stocks"),
  );
});
