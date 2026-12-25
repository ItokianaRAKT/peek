import assert from "node:assert/strict";
import { test } from "node:test";
import { formatChange, formatCost, formatCount, formatLatency } from "./format.ts";

test("formats values on both sides of each threshold", () => {
  assert.deepEqual([999.4, 999.6, 1240].map(formatLatency), ["999ms", "1.00s", "1.24s"]);
  assert.deepEqual([0, 1e-8, 0.000123, 0.0421, 12.5].map(formatCost), [
    "$0",
    "<$0.000001",
    "$0.000123",
    "$0.0421",
    "$12.50",
  ]);
  assert.deepEqual([formatChange(88, 100), formatChange(2, 2)], ["-12%", "0%"]);
  assert.deepEqual([1284, 12_900].map(formatCount), ["1,284", "12.9K"]);
});
