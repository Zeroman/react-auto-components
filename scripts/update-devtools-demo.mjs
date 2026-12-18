/**
 * Reproducible recorder for docs/assets/devtools.gif.
 *
 * Records a real agent debugging session against the demo dev server:
 * every app action runs through the `rac` CLI with explicit --page targeting, and the GIF's terminal strip presents
 * selected command results and verified state. Playwright only opens the two demo tabs, waits
 * for readiness, and takes screenshots — it never pretends to be the agent.
 *
 * FFMPEG_PATH overrides the ffmpeg binary (default: ffmpeg from PATH).
 * Scratch frames/logs stay under data/agent-runs/devtools-readme-media/.
 * Output: docs/assets/devtools.gif (1000x860, one frame per CLI step).
 */
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const scratch = resolve(root, "data/agent-runs/devtools-readme-media");
const framesDir = resolve(scratch, "frames");
const racCli = resolve(root, "packages/devtools/dist/cli.js");
const gifPath = resolve(root, "docs/assets/devtools.gif");
const racBin = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";

let discoveryDir;

mkdirSync(scratch, { recursive: true });
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });
rmSync(resolve(scratch, "recorder.log"), { force: true });
const log = (step, message) =>
  writeFileSync(resolve(scratch, "recorder.log"), `[${step}] ${message}\n`, {
    flag: "a",
  });

// Async CLI: the Vite server runs in this process, so spawnSync would
// deadlock its event loop. allowFailure lets discovery polling survive
// RAC-SERVER-NONE while the bridge writes its discovery file.
const racLog = [];
function rac(args, { quiet = false, allowFailure = false } = {}) {
  return racBin(
    process.execPath,
    [racCli, ...args, "--discovery-dir", discoveryDir],
    {
      cwd: resolve(root, "test-project"),
      maxBuffer: 16 * 1024 * 1024,
    },
  )
    .then(({ stdout }) => {
      const parsed = JSON.parse(stdout);
      racLog.push({ args: `rac ${args.join(" ")}`, ok: true, result: parsed });
      if (!quiet)
        writeFileSync(
          resolve(scratch, "rac-session.json"),
          JSON.stringify(racLog, null, 2),
        );
      log("rac", `rac ${args.join(" ")}`);
      return parsed;
    })
    .catch((error) => {
      const stdout = error.stdout ?? "";
      let parsed;
      try {
        parsed = JSON.parse(stdout);
      } catch {
        parsed = { stdout, stderr: error.stderr ?? "" };
      }
      racLog.push({ args: `rac ${args.join(" ")}`, ok: false, result: parsed });
      if (!quiet)
        writeFileSync(
          resolve(scratch, "rac-session.json"),
          JSON.stringify(racLog, null, 2),
        );
      if (!allowFailure)
        throw new Error(
          `rac ${args.join(" ")} failed: ${stdout} ${error.stderr ?? ""}`,
        );
      return parsed;
    });
}

async function waitFor(fn, label, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let value;
    try {
      value = await fn();
    } catch {
      value = undefined;
    }
    if (value) return value;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const require_ = (await import("node:module")).createRequire(import.meta.url);

async function main() {
  const build = spawnSync("pnpm", ["build:devtools"], { cwd: root });
  if (build.status !== 0) throw new Error("build:devtools failed");
  log("build", "devtools dist rebuilt");

  const encoder = spawnSync(FFMPEG, ["-version"], { encoding: "utf8" });
  if (encoder.status !== 0)
    throw new Error(
      "Install ffmpeg on PATH or set FFMPEG_PATH before recording.",
    );
  discoveryDir = mkdtempSync(resolve(scratch, "discovery-"));
  let server;
  let browser;
  try {
    const { createServer, loadConfigFromFile } = await import("vite");
    const loaded = await loadConfigFromFile(
      { command: "serve", mode: "development" },
      resolve(root, "vite.demo.config.ts"),
    );
    if (!loaded) throw new Error("Could not load the demo Vite configuration.");
    const { reactAutoComponentsDevtools } =
      await import("../packages/devtools/dist/vite.js");
    // Reuse demo aliases and React plugins, replacing only the bridge with an
    // isolated instance. No other running project's discovery files are read.
    server = await createServer({
      ...loaded.config,
      configFile: false,
      root: resolve(root, "test-project"),
      plugins: [
        ...loaded.config.plugins
          .flat(Infinity)
          .filter((p) => p && p.name !== "react-auto-components-devtools"),
        reactAutoComponentsDevtools({ enabled: true, discoveryDir }),
      ],
      server: { host: "127.0.0.1", port: 0, strictPort: true },
      logLevel: "error",
    });
    await server.listen();
    const base = server.resolvedUrls.local[0];
    log("server", `vite ready at ${base}`);
    const { chromium } = require_("@playwright/test");
    browser = await chromium.launch();
    await record(base, browser);
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        await server?.close();
      } finally {
        rmSync(discoveryDir, { recursive: true, force: true });
        log("cleanup", "browser, dev server and isolated discovery closed");
      }
    }
  }
}

main().catch((error) => {
  // Cleanup already ran in main's finally.
  console.error(error);
  process.exit(1);
});

async function record(base, browser) {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 680 },
    deviceScaleFactor: 2,
    locale: "en-US",
  });
  // Tab A is the page the agent drives; tab B is the bystander.
  const tabA = await context.newPage();
  // networkidle never settles here: the bridge holds a long poll open.
  await tabA.goto(`${base}?recording=target`, {
    waitUntil: "domcontentloaded",
  });
  await tabA.waitForSelector(".studio");
  await tabA.waitForSelector("tbody tr");
  await tabA.waitForFunction(() => Boolean(globalThis.__racPageId));
  const tabB = await context.newPage();
  await tabB.goto(`${base}?recording=other`, { waitUntil: "domcontentloaded" });
  await tabB.waitForSelector("tbody tr");
  await tabB.waitForFunction(() => Boolean(globalThis.__racPageId));
  log("pages", "two demo pages registered");

  // Discovery: both tabs must be registered before choosing pages.
  const pages = async () => {
    const result = await rac(["pages"], { quiet: true, allowFailure: true });
    return result.servers?.flatMap((server) => server.pages) ?? [];
  };
  let registry;
  await waitFor(async () => {
    registry = { pages: await pages() };
    const ready = registry.pages?.filter((p) => p.status === "ready") ?? [];
    return ready.length === 2 &&
      ready.some((p) => p.url === tabA.url()) &&
      ready.some((p) => p.url === tabB.url())
      ? ready
      : undefined;
  }, "two registered pages");

  // Exact URL matching, uniqueness asserted — no first-page fallback.
  const pick = (url, label) => {
    const matches = registry.pages.filter(
      (p) => p.status === "ready" && p.url === url,
    );
    if (matches.length !== 1)
      throw new Error(
        `Expected exactly one ${label} page, got ${matches.length}: ${JSON.stringify(matches.map((p) => p.url))}`,
      );
    return matches[0];
  };
  const tablePage = pick(tabA.url(), "table");
  const searchPage = pick(tabB.url(), "search");
  if (tablePage.pageId === searchPage.pageId)
    throw new Error("Target and survivor resolved to the same page");
  const alias = { $PAGE: tablePage.pageId, $OTHER: searchPage.pageId };
  log("discovery", JSON.stringify(alias));

  // Set up the other page through the same explicit CLI, before recording.
  await rac(["goto", "search:manual", "--page", searchPage.pageId]);
  await tabB.waitForURL(/search:manual/);
  await tabB.waitForSelector(".auto-search");
  await waitFor(
    async () =>
      (await pages()).some(
        (p) => p.pageId === searchPage.pageId && p.url === tabB.url(),
      ),
    "other page metadata",
  );

  // Capture the bystander's actual baseline BEFORE any target-page actions.
  const beforeB = await rac(["inspect", "--page", searchPage.pageId]);
  const bField = beforeB.elements.find(
    (e) => e.role === "textbox" && e.actions.includes("fill"),
  );
  if (!bField?.ref) throw new Error("No textbox on the bystander page");
  const baselineB = await rac(["dom", bField.ref, "--page", searchPage.pageId]);
  if (typeof baselineB.data?.value !== "string")
    throw new Error("Bystander baseline value is missing");
  const baselineUrl = tabB.url();

  // The composer renders the full-width app screenshot over a terminal strip.
  const composer = await context.newPage();
  await composer.setViewportSize({ width: 1000, height: 860 });
  let frameIndex = 0;
  const lines = [];
  const escape = (text) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  async function step(tab, heading, invocation, output, note) {
    lines.push({ kind: "cmd", text: invocation });
    if (note) lines.push({ text: note, tone: "ok" });
    if (output)
      lines.push({
        text: typeof output === "string" ? output : JSON.stringify(output),
      });
    const shot = await tab.screenshot({ animations: "disabled" });
    const recent = lines.slice(-3);
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      * { margin: 0; box-sizing: border-box; }
      body { width: 1000px; height: 860px; display: flex; flex-direction: column; background: #0f1512; color: #e8efe9; font: 14px/1.4 "SF Mono", ui-monospace, Menlo, monospace; }
      header { padding: 8px 14px; border-bottom: 1px solid #263229; color: #9fd6b3; font-weight: 600; font-size: 13px; }
      .app { height: 680px; flex-shrink: 0; background: #f4f6f4; display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .app img { max-width: 100%; max-height: 100%; }
      .strip { flex: 1; padding: 8px 14px; overflow: hidden; }
      .cmd { color: #d9e8dc; background: #1a231d; border-left: 3px solid #3f7d55; padding: 2px 8px; margin: 4px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .out { color: #aebfb2; white-space: pre-wrap; overflow-wrap: anywhere; }
      .ok { color: #9fd6b3; }
      footer { padding: 5px 14px; border-top: 1px solid #263229; color: #7d8f82; font-size: 10.5px; white-space: nowrap; overflow: hidden; }
    </style></head><body>
      <header>React Auto Components   /   Agent CRUD   / ${escape(heading)}</header>
      <div class="app"><img src="data:image/png;base64,${shot.toString("base64")}"></div>
      <div class="strip">${recent
        .map((l) =>
          l.kind === "cmd"
            ? `<div class="cmd">$ ${escape(l.text)}</div>`
            : `<div class="out ${l.tone ?? ""}">${escape(l.text)}</div>`,
        )
        .join("")}</div>
      <footer>Live CLI session · $PAGE and $OTHER identify tabs · $TABLE, $DIALOG and $FORM use fresh refs · output condensed</footer>
    </body></html>`;
    await composer.setContent(html, { waitUntil: "load" });
    await composer.screenshot({
      path: resolve(
        framesDir,
        `frame${String(frameIndex).padStart(2, "0")}.png`,
      ),
    });
    frameIndex += 1;
    log("frame", `${frameIndex - 1}: ${invocation}`);
  }

  // Drive the local example only. Every state-changing command runs once.
  const call = async (...args) =>
    (await rac([...args, "--page", tablePage.pageId])).data;
  const one = (items, label) => {
    assert.equal(items.length, 1, "Expected a unique " + label);
    return items[0];
  };
  const discover = async () => (await call("components")).components;
  const table = async () =>
    one(
      (await discover()).filter((c) => c.id === "rac-table-projects-local"),
      "local table",
    ).ref;
  const modal = async (operation, rowId) => {
    await tabA.getByTestId("rac-dialog").waitFor();
    const entry = one(
      (await discover()).filter(
        (c) =>
          c.type === "AutoDialog" &&
          c.table?.tableId === "projects-local" &&
          c.table.operation === operation &&
          c.table.rowId === rowId,
      ),
      "target dialog",
    );
    return call("describe", entry.ref);
  };
  const patch = async (dialog, values) => {
    const form = one(
      dialog.children.filter((c) => c.type === "AutoForm"),
      "editor",
    );
    const result = await call("patch", form.ref, JSON.stringify(values));
    assert.equal(result.outcome, "completed");
    assert.deepEqual(result.applied, Object.keys(values));
    return result;
  };
  const commit = async (dialog, ...args) => {
    const result = await call("table", dialog.ref, ...args);
    assert.equal(result.outcome, "resolved");
    await tabA.getByTestId("rac-dialog").waitFor({ state: "hidden" });
    return result;
  };
  const record = async (heading, cmd, data, note) => {
    await step(tabA, heading, "rac " + cmd + " --page $PAGE", data, note);
  };
  let ref = await table();
  const baseline = await call("table", ref, "rows");
  assert.equal(baseline.loadState, "ready");
  assert.equal(baseline.total, 48);
  assert.equal((await call("table", ref, "find", "name", "Nebula")).count, 0);
  await record(
    "01   /   Read the project table",
    "table $TABLE rows",
    {
      total: baseline.total,
      pageSize: baseline.pageSize,
      loadState: baseline.loadState,
    },
    "Two tabs connected. Only the local projects table on $PAGE will change.",
  );

  await call("table", ref, "add");
  const add = await modal("add");
  const invalid = await call("table", add.ref, "save");
  assert.equal(invalid.outcome, "invalid");
  assert.ok(invalid.errors.some((e) => e.field === "name"));
  await record(
    "02   /   Catch a missing required field",
    "table $DIALOG save",
    { outcome: invalid.outcome, errors: invalid.errors },
    "Validation kept the form open. No project was added.",
  );
  const filled = await patch(add, { name: "Nebula", budget: 5000 });
  await record(
    "03   /   Fill two fields in one call",
    `patch $FORM '{"name":"Nebula","budget":5000}'`,
    filled,
    "The agent corrects the draft using field keys.",
  );
  const saved = await commit(add, "save");
  ref = await table();
  const created = await call("table", ref, "wait-for", "name", "Nebula");
  assert.equal(created.count, 1);
  const id = one(created.rowIds, "created project");
  const readBudget = async (expected) => {
    const row = await call("table", ref, "get", id);
    assert.equal(row.found, true);
    const name = one(
      row.cells.filter((c) => c.key === "name"),
      "name",
    ).text;
    const budget = one(
      row.cells.filter((c) => c.key === "budget"),
      "budget",
    ).text;
    assert.equal(name, "Nebula");
    assert.equal(budget, expected);
    return { name, budget, total: row.total };
  };
  const initial = await readBudget("¥ 5,000");
  assert.equal(initial.total, baseline.total + 1);
  await record(
    "04   /   Create and check the new record",
    "table $DIALOG save",
    { outcome: saved.outcome, ...initial },
    "A separate read verifies the displayed values and row count.",
  );
  await record(
    "05   /   Find the generated row ID",
    "table $TABLE wait-for name Nebula",
    created,
    "Exactly one rendered row matched. Its ID becomes $ID.",
  );
  await call("table", ref, "edit", id);
  const edit = await modal("edit", id);
  const changed = await patch(edit, { budget: 8000 });
  await record(
    "06   /   Edit the same project",
    `patch $FORM '{"budget":8000}'`,
    changed,
    "The edit dialog is bound to the row ID returned by the table.",
  );
  await commit(edit, "save");
  ref = await table();
  const updated = await readBudget("¥ 8,000");
  assert.equal(updated.total, initial.total);
  await record(
    "07   /   Verify the saved change",
    "table $TABLE get $ID",
    updated,
    "The budget changed from 5,000 to 8,000. The row ID stayed the same.",
  );
  await call("table", ref, "delete", id);
  const deletion = await modal("delete", id);
  await record(
    "08   /   Review the deletion target",
    "table $TABLE delete $ID",
    { operation: deletion.table.operation, rowId: deletion.table.rowId },
    "Opening this dialog has not deleted the record.",
  );
  const deleted = await commit(deletion, "confirm-delete", id);
  ref = await table();
  const absent = await call("table", ref, "get", id);
  assert.equal(absent.found, false);
  assert.equal(absent.total, baseline.total);
  await record(
    "09   /   Confirm and verify removal",
    "table $DIALOG confirm-delete $ID",
    { outcome: deleted.outcome, found: absent.found, total: absent.total },
    "The test row is gone from the local table. The original count is restored.",
  );

  // Finally, compare the unselected page with its pre-action baseline.
  const afterB = await rac(["inspect", "--page", searchPage.pageId]);
  const bUrl = await tabB.evaluate(() => location.href);
  const bStillSearch =
    bUrl === baselineUrl &&
    JSON.stringify(afterB.navigation) === JSON.stringify(beforeB.navigation);
  // Inspect resets refs: match the same field by its stable label, then re-read.
  const afterField = afterB.elements.find(
    (e) =>
      e.role === bField.role &&
      e.name === bField.name &&
      e.field === bField.field &&
      (e.actions ?? []).includes("fill"),
  );
  if (!afterField?.ref)
    throw new Error("Bystander field disappeared after re-inspect");
  const afterDom = await rac([
    "dom",
    afterField.ref,
    "--page",
    searchPage.pageId,
  ]);
  const afterValue = afterDom.data?.value;
  if (!bStillSearch) throw new Error(`Bystander route changed: ${bUrl}`);
  if (afterValue !== baselineB.data.value)
    throw new Error(
      `Bystander field changed: expected ${baselineB.data.value}, got ${JSON.stringify(afterValue)}`,
    );
  await step(
    tabB,
    "10   /   Check the second tab",
    `rac inspect --page $OTHER`,
    {
      route: new URL(bUrl).hash.slice(2),
      field: bField.name || bField.role,
      value: afterValue,
    },
    "same route, same field value — explicit --page keeps the agent on target",
  );

  await composer.close();
  composeGif(frameIndex);
  writeFileSync(
    resolve(scratch, "assertions.json"),
    JSON.stringify(
      {
        targetPageId: tablePage.pageId,
        otherPageId: searchPage.pageId,
        created: initial,
        updated,
        deleted: absent,
        rowId: id,
        validation: invalid.errors,
        otherBefore: baselineB.data.value,
        otherAfter: afterValue,
        otherUrlUnchanged: bUrl === baselineUrl,
        otherNavigationUnchanged: bStillSearch,
        frames: frameIndex,
        actionsThroughRac: true,
      },
      null,
      2,
    ),
  );
}

function composeGif(frameCount) {
  const run = (args) => {
    const result = spawnSync(FFMPEG, args, { encoding: "utf8" });
    if (result.status !== 0)
      throw new Error(`ffmpeg ${args.join(" ")} failed: ${result.stderr}`);
  };
  const palette = resolve(framesDir, "palette.png");
  const stagedGif = resolve(framesDir, "devtools.gif");
  // Hold each verified step for two seconds.
  run([
    "-y",
    "-framerate",
    "0.5",
    "-i",
    resolve(framesDir, "frame%02d.png"),
    "-vf",
    "scale=1000:-2:flags=lanczos,palettegen=stats_mode=diff",
    palette,
  ]);
  run([
    "-y",
    "-framerate",
    "0.5",
    "-i",
    resolve(framesDir, "frame%02d.png"),
    "-i",
    palette,
    "-lavfi",
    "scale=1000:-2:flags=lanczos [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=3",
    "-loop",
    "0",
    "-frames:v",
    String(frameCount),
    stagedGif,
  ]);
  renameSync(stagedGif, gifPath);
  log("gif", `${frameCount} frames -> ${gifPath}`);
  console.log(`GIF written to ${gifPath} (${frameCount} frames)`);
}
