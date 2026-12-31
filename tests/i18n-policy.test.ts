import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

const root = process.cwd();
const config = JSON.parse(
  readFileSync(resolve(root, "locales.config.json"), "utf8"),
) as { source: string; active: string[] };

test("locale policy config is coherent", () => {
  expect(config.source).toBe("en");
  expect(config.active).toEqual(["zh-CN"]);
});

test("docs/i18n holds exactly the active locales", () => {
  const dir = resolve(root, "docs/i18n");
  const onDisk = readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        // A folder left with only OS metadata (.DS_Store) is not a locale.
        readdirSync(resolve(dir, entry.name)).some(
          (name) => !name.startsWith("."),
        ),
    )
    .map((entry) => entry.name);
  expect(
    onDisk.sort(),
    "Every locale under docs/i18n must be listed as active in locales.config.json, and every active locale needs its directory.",
  ).toEqual([...config.active].sort());
});
