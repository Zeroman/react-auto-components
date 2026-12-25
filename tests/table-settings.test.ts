import { test, expect } from "vitest";
import {
  reconcileSettings,
  initialSettings,
  resetActiveTab,
  isActiveTabDefault,
} from "../src/components/AutoTable/settings";
test("new columns join layout and removed columns disappear while intentional hiding remains", () => {
  const saved = initialSettings(["a", "b"]);
  saved.layout.presets[0].value.hidden = ["b"];
  const next = reconcileSettings(saved, ["b", "c"], {});
  expect(next.layout.presets[0].value.order).toEqual(["b", "c"]);
  expect(next.layout.presets[0].value.hidden).toEqual(["b"]);
});
test("version changes only reset their own preset category", () => {
  const saved = initialSettings(["a"]);
  saved.sort.presets[0].value = [{ id: "a", desc: true }];
  saved.layout.presets[0].value.density = "compact";
  const next = reconcileSettings(saved, ["a"], { sort: 2 });
  expect(next.sort.presets[0].value).toEqual([]);
  expect(next.layout.presets[0].value.density).toBe("compact");
});
test("resetActiveTab only restores the active preset of the requested tab and respects column defaults", () => {
  const base = { hidden: ["c"], pin: { a: "left" as const } };
  const keys = ["a", "b", "c"];
  const exportKeys = ["a", "b"];
  const saved = initialSettings(keys, base);
  saved.export.presets[0].value.columns = ["a", "b"];
  expect(isActiveTabDefault(saved, "layout", keys, base, exportKeys)).toBe(
    true,
  );
  expect(isActiveTabDefault(saved, "export", keys, base, exportKeys)).toBe(
    true,
  );

  saved.layout.presets[0].value = {
    order: ["b", "a", "c"],
    hidden: ["b"],
    widths: { a: 240 },
    pin: { b: "right" },
    density: "compact",
  };
  saved.sort.presets[0].value = [{ id: "a", desc: true }];
  saved.export.presets[0].value.format = "xlsx";
  expect(isActiveTabDefault(saved, "layout", keys, base, exportKeys)).toBe(
    false,
  );
  expect(isActiveTabDefault(saved, "sort", keys, base, exportKeys)).toBe(false);

  const resetLayout = resetActiveTab(saved, "layout", keys, base, exportKeys);
  expect(
    isActiveTabDefault(resetLayout, "layout", keys, base, exportKeys),
  ).toBe(true);
  expect(resetLayout.layout.presets[0].value.hidden).toEqual(["c"]);
  expect(resetLayout.layout.presets[0].value.pin).toEqual({ a: "left" });
  expect(resetLayout.sort.presets[0].value).toEqual([{ id: "a", desc: true }]);
  expect(resetLayout.export.presets[0].value.format).toBe("xlsx");

  const resetExport = resetActiveTab(
    resetLayout,
    "export",
    keys,
    base,
    exportKeys,
  );
  expect(resetExport.export.presets[0].value.columns).toEqual(["a", "b"]);
  expect(resetExport.export.presets[0].value.format).toBe("csv");
});
