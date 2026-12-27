import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMatcher,
  story,
  changes,
  passage,
  quote,
  withinWindow,
} from "../src/world/context.ts";

const match = buildMatcher([
  { name: "United States", code: "US" },
  { name: "Sudan", code: "SD" },
  { name: "South Sudan", code: "SS" },
  { name: "Ukraine", code: "UA" },
]);
const item = story(
  {
    id: "a",
    source: "UN News",
    title: "Ceasefire talks in South Sudan and Ukraine",
    time: 1000,
    url: "https://news.un.org/a",
    conflict: true,
    trade: false,
  },
  match,
  (c) => c,
);
test("Headline matches preserve country mentions without inventing precise coordinates", () => {
  assert.deepEqual(item.countries, ["SS", "UA"]);
  assert.equal(item.point, undefined);
  assert.deepEqual(match("Tell us about Ukrainian talks with US officials"), [
    "UA",
    "US",
  ]);
  assert.deepEqual(match("A national election"), []);
  assert.equal(item.kind, "Conflict");
});
test("Window filters preserve delayed snapshots and reject future reports", () => {
  assert.equal(withinWindow(item, 2000, 3000), false);
  assert.equal(withinWindow({ ...item, snapshot: true }, 2000, 3000), true);
  assert.equal(withinWindow(item, 100, 500), false);
});
test("New and updated records are detected without counting repeat polls", () => {
  assert.deepEqual(changes([item], [{ ...item }]), []);
  assert.deepEqual(
    changes(
      [item],
      [
        { ...item, metric: "Revised" },
        { ...item, id: "other" },
      ],
    ),
    [item.id, "other"],
  );
});
test("Passages and market benchmarks carry reference locations and source dates", () => {
  const p = passage({
    id: "chokepoint6",
    name: "Strait of Hormuz",
    date: "2026-12-20",
    ships: 4,
    baseline: 4,
    change: 0,
    history: [],
  });
  assert.deepEqual(p.countries, ["OM", "IR"]);
  assert.equal(p.time, Date.UTC(2026, 11, 20));
  const data = {
    symbol: "^N225",
    name: "Nikkei",
    group: "Indices",
    time: 1234,
    price: 20000,
    currency: "JPY",
    url: "https://finance.yahoo.com/",
    history: [5, 6],
    change: 2,
  };
  assert.equal(quote(data).country, "JP");
  assert.equal(quote({ ...data, group: "Currencies" }).point, undefined);
});
