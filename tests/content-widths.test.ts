import { expect, test } from "vitest";
import { distributeWidths } from "../src/components/AutoTable/contentWidths";

const samples = [
  { key: "manual", floor: 60, natural: 200, fixed: 80 },
  { key: "amount", floor: 120, natural: 120 },
  { key: "description", floor: 100, natural: 300 },
];

test("content widths protect unbreakable floors, then share remaining space", () => {
  expect(distributeWidths(samples, 240)).toEqual({
    manual: 80,
    amount: 120,
    description: 100,
  });
  expect(distributeWidths(samples, 400)).toEqual({
    manual: 80,
    amount: 120,
    description: 200,
  });
  expect(distributeWidths(samples, 710)).toEqual({
    manual: 80,
    amount: 180,
    description: 450,
  });
});

test("fixed and empty layouts do not manufacture a stretch column", () => {
  expect(distributeWidths([], 640)).toEqual({});
  expect(distributeWidths(samples.slice(0, 1), 640)).toEqual({ manual: 80 });
});
