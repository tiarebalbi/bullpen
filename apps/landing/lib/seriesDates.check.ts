import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseSeries } from "./series.js";
import { plannedInThePast, publishedInTheFuture, todayUtc } from "./seriesDates.js";

// Run by `pnpm check:series-dates`, not by the unit-test run: the stale-plan half fails on its own once a planned date passes, which must not break unrelated PRs.
const real = parseSeries(readFileSync(join(import.meta.dirname, "..", "..", "..", "content", "series.json"), "utf8"));

it("no published date is later than today", () => {
  expect(publishedInTheFuture(real, todayUtc()).map((p) => p.message)).toEqual([]);
});

it("no planned date is before today", () => {
  expect(plannedInThePast(real, todayUtc()).map((p) => p.message)).toEqual([]);
});
