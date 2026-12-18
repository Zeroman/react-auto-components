import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  test,
  expect,
  chromium,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

/**
 * Agent bridge E2E against the current protocol:
 * discovery JSON in .rac/servers carries the bearer token (never printed),
 * CLI-style calls use the Authorization header, the page client registers the
 * page under window.__racPageId, and every command names its target page.
 */

interface Discovery {
  protocolVersion: number;
  serverId: string;
  url: string;
  token: string;
  pid: number;
  root: string;
}
interface PageRecord {
  pageId: string;
  connectionId: string;
  title: string;
  url: string;
  status: "ready" | "offline";
}
type Json = Record<string, unknown>;

let cached: Discovery | undefined;

/**
 * Picks the live 4174 server. Killed dev servers leave their discovery file
 * behind (no close hook runs on SIGKILL), so candidates are health-checked
 * exactly like the CLI does. Tokens are never logged.
 */
async function discovery(): Promise<Discovery> {
  if (cached) return cached;
  const dir = join(
    fileURLToPath(import.meta.url),
    "..",
    "..",
    ".rac",
    "servers",
  );
  const candidates = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map(
      (name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as Discovery,
    )
    .filter((entry) => entry.url.includes(":4174"));
  expect(
    candidates.length,
    "at least one discovery file for the 4174 dev server",
  ).toBeGreaterThan(0);
  for (const entry of candidates) {
    try {
      const response = await fetch(`${entry.url}/__rac/health`, {
        headers: { Authorization: `Bearer ${entry.token}` },
        signal: AbortSignal.timeout(2000),
      });
      const health = (await response.json()) as {
        serverId?: string;
        protocolVersion?: number;
      };
      if (
        response.ok &&
        health.serverId === entry.serverId &&
        health.protocolVersion === 1
      ) {
        cached = entry;
        return entry;
      }
    } catch {
      /* stale file from a dead server */
    }
  }
  throw new Error("No live dev server behind the 4174 discovery files.");
}

const auth = async () => ({
  Authorization: `Bearer ${(await discovery()).token}`,
});

async function call(
  request: APIRequestContext,
  method: "GET" | "POST",
  path: string,
  body?: Json,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: Json }> {
  const response = await request.fetch(path, {
    method,
    headers: { ...(await auth()), ...headers },
    ...(body === undefined
      ? {}
      : { data: JSON.stringify(body), "content-type": "application/json" }),
  });
  let json: Json = {};
  try {
    json = (await response.json()) as Json;
  } catch {
    /* binary or empty body */
  }
  return { status: response.status(), json };
}

async function command(
  request: APIRequestContext,
  pageId: string,
  cmd: string,
  payload: Json = {},
): Promise<{ status: number; json: Json }> {
  return call(request, "POST", "/__rac/command", { pageId, cmd, payload });
}

/** Waits for the page client to register this tab with the bridge. */
async function bridgePageId(page: Page): Promise<string> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (globalThis as { __racPageId?: string }).__racPageId ?? "",
        ),
      { timeout: 20000 },
    )
    .toBeTruthy();
  return page.evaluate(
    () => (globalThis as { __racPageId?: string }).__racPageId as string,
  );
}

async function newConnectedPage(contextPage: Page): Promise<Page> {
  const extra = await contextPage.context().newPage();
  await extra.goto("/");
  await bridgePageId(extra);
  return extra;
}

async function pages(request: APIRequestContext): Promise<PageRecord[]> {
  const { json } = await call(request, "GET", "/__rac/pages");
  return json.pages as PageRecord[];
}

async function disconnect(
  request: APIRequestContext,
  record: PageRecord,
): Promise<void> {
  await call(request, "POST", "/__rac/disconnect", {
    pageId: record.pageId,
    connectionId: record.connectionId,
  });
}

/**
 * RAC live demo (form:rac / search:rac). These tests drive the demo pages
 * through the real bridge commands (goto/inspect/fill/click) rather than
 * Playwright.fill, so they regress exactly what an agent user experiences.
 * Downstream assertions target the demo's exact testids — the visual preview
 * card AND the controlled JSON panel, the result count AND list — so a change
 * that only updates the DOM input without re-rendering React state fails.
 */
test.describe("RAC live demo", () => {
  type Elements = Json[];

  const preview = (page: Page) =>
    page.locator('[data-testid="rac-form-preview"]');
  const formJson = (page: Page) =>
    page.locator('[data-testid="rac-form-json"]');
  const formStatus = (page: Page) =>
    page.locator('[data-testid="rac-form-status"]');
  const searchCount = (page: Page) =>
    page.locator('[data-testid="rac-search-count"]');
  const searchResults = (page: Page) =>
    page.locator('[data-testid="rac-search-results"]');
  const searchDraft = (page: Page) =>
    page.locator('[data-testid="rac-search-draft"]');
  const searchApplied = (page: Page) =>
    page.locator('[data-testid="rac-search-applied"]');

  const ALL_PROJECTS = [
    "Atlas",
    "Atlas Mobile",
    "Beacon",
    "Cedar",
    "Delta",
    "Ember",
  ] as const;

  async function inspectElements(
    request: APIRequestContext,
    pageId: string,
  ): Promise<Elements> {
    const inspect = await command(request, pageId, "inspect");
    expect(inspect.status, String(JSON.stringify(inspect.json))).toBe(200);
    return inspect.json.elements as Elements;
  }

  async function gotoDemo(
    page: Page,
    request: APIRequestContext,
    target: string,
  ): Promise<string> {
    await page.goto("/");
    const pageId = await bridgePageId(page);
    const nav = await command(request, pageId, "goto", { target });
    expect(nav.status, String(JSON.stringify(nav.json))).toBe(200);
    await expect(page).toHaveURL(new RegExp(target));
    await expect(page.getByText("RAC live demo").first()).toBeVisible();
    return pageId;
  }

  function pick(
    elements: Elements,
    what: string,
    matches: (element: Json) => boolean,
  ): Json {
    const element = elements.find(matches);
    expect(element, `${what} exposed by inspect`).toBeTruthy();
    return element!;
  }

  /**
   * Editable field scoped by accessible name and owning component group, so
   * same-named fields on a page with several AutoForm/AutoSearch instances
   * stay unambiguous.
   */
  const editable =
    (namePattern: RegExp, componentPattern?: RegExp, rolePattern?: RegExp) =>
    (element: Json): boolean =>
      !element.disabled &&
      String(element.name ?? "").match(namePattern) !== null &&
      (element.actions as string[]).includes("fill") &&
      (componentPattern
        ? componentPattern.test(String(element.component ?? ""))
        : true) &&
      (rolePattern ? rolePattern.test(String(element.role)) : true);

  async function bridgeFill(
    request: APIRequestContext,
    pageId: string,
    ref: string,
    value: string,
  ): Promise<void> {
    const fill = await command(request, pageId, "fill", { ref, value });
    expect(fill.status, String(JSON.stringify(fill.json))).toBe(200);
  }

  async function bridgeClick(
    request: APIRequestContext,
    pageId: string,
    ref: string,
  ): Promise<void> {
    const click = await command(request, pageId, "click", { ref });
    expect(click.status, String(JSON.stringify(click.json))).toBe(200);
  }

  test("discover, describe and inspect a live form with fresh refs", async ({
    page,
    request,
  }) => {
    const pageId = await gotoDemo(page, request, "form:rac");
    await expect(formJson(page)).toContainText("Atlas");
    const list = await command(request, pageId, "components");
    const form = (list.json.data as { components: Json[] }).components.find(
      (c) => c.type === "AutoForm",
    );
    expect(form).toBeDefined();
    const description = await command(request, pageId, "describe", {
      component: form!.ref,
    });
    const schema = description.json.data as Json;
    expect(schema.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "budget", type: "integer" }),
      ]),
    );
    expect(JSON.stringify(schema)).not.toContain("Atlas");
    const result = await command(request, pageId, "inspect", {
      component: schema.ref,
    });
    expect(result.json.elements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "name", value: "Atlas" }),
      ]),
    );
  });

  test("table commands add, read, edit and explicitly confirm a single deletion", async ({
    page,
    request,
  }) => {
    test.setTimeout(90000);
    await page.goto("/");
    const pageId = await bridgePageId(page);
    const table = page.getByTestId("rac-table-projects-local");
    const dialog = page.getByTestId("rac-dialog");
    await expect(table).toBeVisible();
    const run = async (cmd: string, payload: Json = {}) => {
      const response = await command(request, pageId, cmd, payload);
      expect(response.status, JSON.stringify(response.json)).toBe(200);
      return response.json.data as Json;
    };
    const component = async (type: string) => {
      const list = (await run("components")).components as Json[];
      const targets = list.filter(
        (c) =>
          c.type === type &&
          (type !== "AutoTable" || c.id === "rac-table-projects-local"),
      );
      expect(targets).toHaveLength(1);
      return targets[0];
    };
    const act = (ref: unknown, action: string, rowId?: string) =>
      run("table", { ref, action, rowId });
    const open = async (operation: string, rowId?: string) => {
      const { ref } = await component("AutoTable");
      expect(await act(ref, operation, rowId)).toMatchObject({
        executed: true,
      });
      await expect(dialog).toBeVisible();
      const modal = await component("AutoDialog");
      expect(modal.table).toMatchObject({
        tableId: "projects-local",
        operation,
        ...(rowId ? { rowId } : {}),
      });
      return run("describe", { component: modal.ref });
    };
    const save = async (modal: Json, name: string) => {
      const form = (modal.children as Json[]).find(
        (c) => c.type === "AutoForm",
      )!;
      expect(
        await run("patch", { ref: form.ref, values: { name, budget: 5000 } }),
      ).toMatchObject({ outcome: "completed", applied: ["name", "budget"] });
      expect(await act(modal.ref, "save")).toMatchObject({
        outcome: "resolved",
      });
      await expect(dialog).toBeHidden();
    };
    const add = await open("add");
    expect(await act(add.ref, "save")).toMatchObject({
      outcome: "invalid",
      errors: expect.arrayContaining([
        expect.objectContaining({ field: "name", message: expect.any(String) }),
      ]),
    });
    await expect(dialog).toBeVisible();
    await save(add, "Agent CRUD test");
    const { ref } = await component("AutoTable");
    const rows = await act(ref, "rows");
    expect(rows).toMatchObject({ loadState: "ready", pageIndex: 0, total: 49 });
    const matches = await run("table", {
      ref,
      action: "wait-for",
      column: "name",
      text: "Agent CRUD test",
    });
    expect(matches.count).toBe(1);
    const id = (matches.rowIds as string[])[0];
    expect(rows.rowIds).toContain(id);
    expect(
      await run("table", {
        ref,
        action: "find",
        column: "budget",
        text: "¥ 5,000",
      }),
    ).toMatchObject({ rowIds: expect.arrayContaining([id]) });
    expect((await act(ref, "get", id)).cells).toContainEqual({
      key: "name",
      text: "Agent CRUD test",
    });
    await save(await open("edit", id), "Edited by key");
    expect(
      (await act((await component("AutoTable")).ref, "get", id)).cells,
    ).toContainEqual({ key: "name", text: "Edited by key" });
    const deletion = await open("delete", id);
    for (const action of ["save", "confirm-delete"]) {
      const refused = await command(request, pageId, "table", {
        ref: deletion.ref,
        action,
        rowId: "different",
      });
      expect(refused.json.code).toBe("RAC-PAGE-ACTION");
      await expect(dialog).toBeVisible();
    }
    expect(await act(deletion.ref, "confirm-delete", id)).toMatchObject({
      outcome: "resolved",
      rowId: id,
    });
    await expect(dialog).toBeHidden();
    expect(
      await act((await component("AutoTable")).ref, "get", id),
    ).toMatchObject({ found: false, total: 48 });
  });

  test("field keys update the controlled form and reveal dependent fields", async ({
    page,
    request,
  }) => {
    const pageId = await gotoDemo(page, request, "form:rac");
    await expect(formJson(page)).toContainText("Atlas");
    const result = await command(request, pageId, "components");
    const ref = (result.json.data as { components: Json[] }).components.find(
      (c) => c.type === "AutoForm",
    )!.ref;
    for (const [field, value] of [
      ["budget", "950"],
      ["enabled", "true"],
      ["code", "KEY-1"],
    ]) {
      if (field === "code")
        await expect(page.getByTestId("rac-field-code")).toBeVisible();
      const changed = await command(request, pageId, "set-field", {
        ref,
        field,
        value,
      });
      expect(changed.json.data).toMatchObject({ executed: true });
    }
    await expect(formJson(page)).toContainText('"budget": 950');
    await expect(formJson(page)).toContainText('"code": "KEY-1"');
  });

  test("semantic manual search exposes a draft, applies it and resets", async ({
    page,
    request,
  }) => {
    const pageId = await gotoDemo(page, request, "search:rac");
    await expect(searchCount(page)).toHaveText("6 projects");
    await page
      .getByRole("combobox", { name: /search mode/i })
      .selectOption("manual");
    const result = await command(request, pageId, "components");
    const ref = (result.json.data as { components: Json[] }).components.find(
      (c) => c.type === "AutoSearch",
    )!.ref;
    const search = async (action: string) =>
      (await command(request, pageId, "search", { ref, action })).json.data;
    const changed = await command(request, pageId, "set-field", {
      ref,
      field: "name",
      value: "Atlas",
    });
    expect(changed.json.data).toMatchObject({ executed: true });
    await expect(searchDraft(page)).toContainText("Atlas");
    expect(await search("state")).toMatchObject({
      mode: "manual",
      phase: "draft",
      partial: false,
      draft: {
        children: [{ field: "name", operator: "contains", value: "Atlas" }],
      },
    });
    await expect(searchCount(page)).toHaveText("6 projects");
    expect(await search("apply")).toMatchObject({ executed: true });
    await expect(searchCount(page)).toHaveText("2 projects");
    expect(await search("state")).toMatchObject({
      phase: "resolved",
      alerts: [],
    });
    expect(await search("reset")).toMatchObject({ executed: true });
    await expect(searchCount(page)).toHaveText("6 projects");
    expect(await search("state")).toMatchObject({ draft: { children: [] } });
  });

  test("goto form:rac lands on the RAC live demo route", async ({
    page,
    request,
  }) => {
    test.setTimeout(90000);
    await gotoDemo(page, request, "form:rac");
  });

  test("form:rac fill drives preview and JSON, enabling reveals code, reset restores", async ({
    page,
    request,
  }) => {
    test.setTimeout(120000);
    const pageId = await gotoDemo(page, request, "form:rac");

    // Defaults, in both the visual preview card and the controlled JSON.
    await expect(preview(page)).toContainText("Atlas");
    await expect(preview(page)).toContainText("1200");
    await expect(formStatus(page)).toHaveAttribute("data-on", "false");
    await expect(formJson(page)).toContainText('"name": "Atlas"');
    await expect(formJson(page)).toContainText('"budget": 1200');
    await expect(formJson(page)).toContainText('"enabled": false');

    // Bridge fill on the name textbox; the readouts must follow onChange.
    let elements = await inspectElements(request, pageId);
    const nameField = pick(
      elements,
      "project name textbox (AutoForm group)",
      editable(/project name/i, /AutoForm/i, /textbox/),
    );
    await bridgeFill(request, pageId, nameField.ref as string, "Nebula-9");
    await expect(preview(page)).toContainText("Nebula-9");
    await expect(formJson(page)).toContainText('"name": "Nebula-9"');

    // The budget is a native numeric input: inspect must report the real
    // spinbutton role, and filling it drives the numeric preview/JSON.
    const budgetField = pick(
      elements,
      "budget field (AutoForm group)",
      editable(/budget/i, /AutoForm/i),
    );
    expect(String(budgetField.role)).toBe("spinbutton");
    await bridgeFill(request, pageId, budgetField.ref as string, "741");
    await expect(preview(page)).toContainText("741");
    await expect(formJson(page)).toContainText('"budget": 741');

    // Turning Enabled on reveals the hidden internal code field.
    elements = await inspectElements(request, pageId);
    const enableControl = pick(
      elements,
      "enabled switch (AutoForm group)",
      (element) =>
        !element.disabled &&
        /enabled/i.test(String(element.name ?? "")) &&
        /AutoForm/i.test(String(element.component ?? "")) &&
        (["checkbox", "switch"].includes(String(element.role))
          ? (element.actions as string[]).includes("fill") ||
            (element.actions as string[]).includes("click")
          : false),
    );
    expect(["checkbox", "switch"]).toContain(String(enableControl.role));
    if ((enableControl.actions as string[]).includes("fill")) {
      await bridgeFill(request, pageId, enableControl.ref as string, "true");
    } else {
      await bridgeClick(request, pageId, enableControl.ref as string);
    }
    await expect(formStatus(page)).toHaveAttribute("data-on", "true");
    await expect(preview(page)).toContainText("Enabled");

    // The revealed code field feeds the same controlled state.
    elements = await inspectElements(request, pageId);
    const codeField = pick(
      elements,
      "internal code textbox after enabling (AutoForm group)",
      editable(/internal code/i, /AutoForm/i, /textbox/),
    );
    await bridgeFill(request, pageId, codeField.ref as string, "RAC-CODE-77");
    await expect(preview(page)).toContainText("RAC-CODE-77");
    await expect(formJson(page)).toContainText('"code": "RAC-CODE-77"');

    // Reset restores every default, hiding the code field again.
    elements = await inspectElements(request, pageId);
    const resetButton = pick(
      elements,
      "reset button (AutoForm group)",
      (element) =>
        element.role === "button" &&
        /^reset$/i.test(String(element.name ?? "")) &&
        /AutoForm/i.test(String(element.component ?? "")),
    );
    await bridgeClick(request, pageId, resetButton.ref as string);

    await expect(preview(page)).toContainText("Atlas");
    await expect(preview(page)).toContainText("1200");
    await expect(formStatus(page)).toHaveAttribute("data-on", "false");
    await expect(formJson(page)).toContainText('"name": "Atlas"');
    await expect(formJson(page)).toContainText('"budget": 1200');
    await expect(formJson(page)).toContainText('"enabled": false');
    await expect(formJson(page)).toContainText('"code": ""');
    await expect(preview(page)).not.toContainText("Nebula-9");
    await expect(preview(page)).not.toContainText("RAC-CODE-77");

    elements = await inspectElements(request, pageId);
    expect(
      elements.some(editable(/internal code/i, /AutoForm/i)),
      "internal code hidden again after reset",
    ).toBe(false);
    const restoredName = pick(
      elements,
      "project name textbox after reset (AutoForm group)",
      editable(/project name/i, /AutoForm/i),
    );
    const dom = await command(request, pageId, "dom", {
      ref: restoredName.ref,
    });
    expect((dom.json.data as { value?: string })?.value).toBe("Atlas");
  });

  test("search:rac instant mode filters live, no-match empties, reset restores six", async ({
    page,
    request,
  }) => {
    test.setTimeout(120000);
    const pageId = await gotoDemo(page, request, "search:rac");

    // All six fixed projects, with the exact count readout.
    await expect(searchCount(page)).toHaveText("6 projects");
    for (const name of ALL_PROJECTS) {
      await expect(
        searchResults(page).getByText(name, { exact: true }),
      ).toBeVisible();
    }
    await expect(searchDraft(page)).toContainText('"name": ""');
    await expect(searchApplied(page)).toContainText('"children": []');

    // Instant mode applies every edit, case-insensitively ("ATLAS" still 2).
    const elements = await inspectElements(request, pageId);
    const nameField = pick(
      elements,
      "name criteria textbox (AutoSearch group)",
      editable(/project name/i, /^rac-search-panel$/i),
    );
    await bridgeFill(request, pageId, nameField.ref as string, "ATLAS");
    await expect(searchCount(page)).toHaveText("2 projects");
    await expect(
      searchResults(page).getByText("Atlas", { exact: true }),
    ).toBeVisible();
    await expect(
      searchResults(page).getByText("Atlas Mobile", { exact: true }),
    ).toBeVisible();
    for (const gone of ["Beacon", "Cedar", "Delta", "Ember"]) {
      await expect(
        searchResults(page).getByText(gone, { exact: true }),
      ).toHaveCount(0);
    }
    await expect(searchDraft(page)).toContainText('"name": "ATLAS"');
    await expect(searchApplied(page)).toContainText('"value": "ATLAS"');

    // A no-match query empties the list with a visible empty state.
    await bridgeFill(request, pageId, nameField.ref as string, "zzq-no-match");
    await expect(searchCount(page)).toHaveText("0 projects");
    await expect(
      searchResults(page).getByText("No projects match the applied criteria."),
    ).toBeVisible();
    for (const name of ["Atlas", "Beacon", "Ember"]) {
      await expect(
        searchResults(page).getByText(name, { exact: true }),
      ).toHaveCount(0);
    }

    // Reset restores all six and clears the applied criteria.
    const afterEmpty = await inspectElements(request, pageId);
    const resetButton = pick(
      afterEmpty,
      "reset button (AutoSearch group)",
      (element) =>
        element.role === "button" &&
        /^reset$/i.test(String(element.name ?? "")) &&
        /^rac-search-panel$/i.test(String(element.component ?? "")),
    );
    await bridgeClick(request, pageId, resetButton.ref as string);
    await expect(searchCount(page)).toHaveText("6 projects");
    for (const name of ALL_PROJECTS) {
      await expect(
        searchResults(page).getByText(name, { exact: true }).first(),
      ).toBeVisible();
    }
    await expect(searchDraft(page)).toContainText('"name": ""');
    await expect(searchApplied(page)).toContainText('"children": []');
  });

  test("search:rac manual mode holds results until Search, then reset restores six", async ({
    page,
    request,
  }) => {
    test.setTimeout(120000);
    const pageId = await gotoDemo(page, request, "search:rac");
    await expect(searchCount(page)).toHaveText("6 projects");

    // Manual mode is a labelled select, driven through the bridge fill.
    let elements = await inspectElements(request, pageId);
    const modeSelect = pick(
      elements,
      "search mode select",
      editable(/search mode/i, undefined, /combobox/),
    );
    expect(
      (modeSelect.options as Json[]).map((option) => option.value),
    ).toEqual(["instant", "manual"]);
    await bridgeFill(request, pageId, modeSelect.ref as string, "manual");

    // Editing the draft must not change the applied result list.
    elements = await inspectElements(request, pageId);
    const nameField = pick(
      elements,
      "name criteria textbox (AutoSearch group)",
      editable(/project name/i, /^rac-search-panel$/i),
    );
    await bridgeFill(request, pageId, nameField.ref as string, "Atlas");
    await expect(searchCount(page)).toHaveText("6 projects");
    await expect(
      searchResults(page).getByText("Beacon", { exact: true }),
    ).toBeVisible();
    await expect(
      searchResults(page).getByText("Delta", { exact: true }),
    ).toBeVisible();
    await expect(searchDraft(page)).toContainText('"name": "Atlas"');
    await expect(searchApplied(page)).toContainText('"children": []');

    // Search applies the draft: only the two Atlas rows survive.
    elements = await inspectElements(request, pageId);
    const searchButton = pick(
      elements,
      "search button (AutoSearch group)",
      (element) =>
        element.role === "button" &&
        /^search$/i.test(String(element.name ?? "")) &&
        /^rac-search-panel$/i.test(String(element.component ?? "")),
    );
    await bridgeClick(request, pageId, searchButton.ref as string);
    await expect(searchCount(page)).toHaveText("2 projects");
    await expect(
      searchResults(page).getByText("Atlas", { exact: true }),
    ).toBeVisible();
    await expect(
      searchResults(page).getByText("Atlas Mobile", { exact: true }),
    ).toBeVisible();
    for (const gone of ["Beacon", "Cedar", "Delta", "Ember"]) {
      await expect(
        searchResults(page).getByText(gone, { exact: true }),
      ).toHaveCount(0);
    }
    await expect(searchApplied(page)).toContainText('"value": "Atlas"');

    // Reset restores all six.
    elements = await inspectElements(request, pageId);
    const resetButton = pick(
      elements,
      "reset button (AutoSearch group)",
      (element) =>
        element.role === "button" &&
        /^reset$/i.test(String(element.name ?? "")) &&
        /^rac-search-panel$/i.test(String(element.component ?? "")),
    );
    await bridgeClick(request, pageId, resetButton.ref as string);
    await expect(searchCount(page)).toHaveText("6 projects");
    for (const name of ["Beacon", "Cedar", "Delta", "Ember"]) {
      await expect(
        searchResults(page).getByText(name, { exact: true }).first(),
      ).toBeVisible();
    }
  });
});

test("bridge health, auth and origin enforcement", async ({ request }) => {
  const health = await call(request, "GET", "/__rac/health");
  expect(health.status).toBe(200);
  expect(health.json.protocolVersion).toBe(1);
  expect(health.json.status).toBe("ready");
  expect(Array.isArray(health.json.capabilities)).toBe(true);
  expect(health.json.capabilities as string[]).not.toContain("eval");

  const anonymous = await request.get("/__rac/health");
  expect(anonymous.status()).toBe(403);
  expect(((await anonymous.json()) as Json).code).toBe("RAC-DEVTOOLS-AUTH");

  const foreign = await request.fetch("/__rac/health", {
    headers: { Authorization: "Bearer not-the-real-token" },
  });
  expect(foreign.status()).toBe(403);

  const crossOrigin = await call(request, "GET", "/__rac/health", undefined, {
    Origin: "http://evil.example",
  });
  expect(crossOrigin.status).toBe(403);
  expect(crossOrigin.json.code).toBe("RAC-DEVTOOLS-AUTH");
});

test("inspect of one page exposes elements, components and navigation", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const pageId = await bridgePageId(page);

  const { status, json } = await call(
    request,
    "GET",
    `/__rac/inspect?pageId=${encodeURIComponent(pageId)}`,
  );
  expect(status).toBe(200);
  expect(json.status).toBe("success");
  expect(json.pageId).toBe(pageId);
  const elements = json.elements as Json[];
  expect(elements.length).toBeGreaterThan(0);
  expect(elements[0]).toMatchObject({
    ref: expect.any(String),
    role: expect.any(String),
    actions: expect.any(Array),
  });
  expect(Array.isArray(json.components)).toBe(true);
  expect(json.navigation).toMatchObject({ available: true });
  expect(json.title).toEqual(expect.any(String));
  expect(String(json.url)).toContain("127.0.0.1:4174");
});

test("several pages require explicit selection; goto changes only the target", async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  const first = await bridgePageId(page);
  const secondTab = await newConnectedPage(page);
  try {
    const second = await bridgePageId(secondTab);
    expect(second).not.toBe(first);

    // No auto-selection with two ready pages.
    const ambiguous = await call(request, "GET", "/__rac/inspect");
    expect(ambiguous.status).toBe(200);
    expect(ambiguous.json.status).toBe("selection_required");
    expect((ambiguous.json.pages as PageRecord[]).map((p) => p.pageId)).toEqual(
      expect.arrayContaining([first, second]),
    );

    const before = secondTab.url();
    const { status, json } = await command(request, first, "goto", {
      target: "search:remote",
    });
    expect(status, String(JSON.stringify(json))).toBe(200);
    expect(json.status).toBe("success");
    await expect(page).toHaveURL(/search:remote/);
    // Only the targeted tab moves — the survivor keeps its route.
    await expect(secondTab).toHaveURL(before);
    await expect(secondTab).not.toHaveURL(/search:remote/);
  } finally {
    await secondTab.close();
  }
});

test("fill through a current ref drives a controlled React input", async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  const pageId = await bridgePageId(page);
  await command(request, pageId, "goto", { target: "form:component" });
  await expect(page).toHaveURL(/form:component/);
  await expect(page.locator("form.auto-form")).toBeVisible();

  const inspect = await command(request, pageId, "inspect");
  expect(inspect.status).toBe(200);
  const elements = inspect.json.elements as Json[];
  const field = elements.find(
    (e) =>
      e.role === "textbox" &&
      !e.disabled &&
      (e.actions as string[]).includes("fill"),
  );
  expect(field, "an editable textbox on the form example").toBeTruthy();
  const ref = field!.ref as string;

  const fill = await command(request, pageId, "fill", {
    ref,
    value: "RAC-BRIDGE-FILL",
  });
  expect(fill.status, String(JSON.stringify(fill.json))).toBe(200);

  const dom = await command(request, pageId, "dom", { ref });
  expect(dom.status).toBe(200);
  const value = (dom.json.data as { value?: string })?.value;
  expect(value).toBe("RAC-BRIDGE-FILL");
  // The controlled value survives re-renders: React owns it now, not a stale
  // DOM write.
  await page.waitForTimeout(300);
  const again = await command(request, pageId, "dom", { ref });
  expect((again.json.data as { value?: string })?.value).toBe(
    "RAC-BRIDGE-FILL",
  );
});

test("refs expire at the next inspect and stale refs are rejected", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const pageId = await bridgePageId(page);
  await command(request, pageId, "goto", { target: "form:component" });
  await expect(page.locator("form.auto-form")).toBeVisible();

  const first = (await command(request, pageId, "inspect")).json;
  const ref = (first.elements as Json[]).find((e) => e.role === "textbox")!
    .ref as string;
  // A second inspection resets the ref map; the old ref is now stale.
  await command(request, pageId, "inspect");
  const stale = await command(request, pageId, "dom", { ref });
  expect(stale.status).toBe(409);
  expect(stale.json.code).toBe("RAC-PAGE-REF");
  expect(String(stale.json.fix)).toContain("inspect");
});

test("product evaluation stays disabled", async ({ page, request }) => {
  await page.goto("/");
  const pageId = await bridgePageId(page);
  const result = await command(request, pageId, "eval", { code: "1+1" });
  expect(result.status).toBe(409);
  expect(result.json.code).toBe("RAC-DEVTOOLS-EVAL");
  expect(String(result.json.fix)).toContain("allowEval");
});

test("one aborted poll is retried without replaying actions", async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  // Install before goto so the very first poll is deterministically aborted
  // (a poll parked in flight would miss the route).
  let aborted = false;
  await page.route("**/__rac/poll", async (route) => {
    if (!aborted) {
      aborted = true;
      await route.abort("connectionreset");
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  const pageId = await bridgePageId(page);
  await expect.poll(() => aborted, { timeout: 20000 }).toBe(true);

  // Replay probe: a visible button counting its own clicks in the DOM. After
  // the poll abort and retry, one click command must click it exactly once.
  await page.evaluate(() => {
    const probe = document.createElement("button");
    probe.id = "rac-replay-probe";
    probe.setAttribute("data-testid", "rac-replay-probe");
    probe.setAttribute("aria-label", "RAC-REPLAY-PROBE");
    probe.dataset.clicks = "0";
    probe.textContent = "probe";
    probe.addEventListener("click", () => {
      probe.dataset.clicks = String(Number(probe.dataset.clicks ?? "0") + 1);
    });
    document.body.appendChild(probe);
  });

  const inspect = await command(request, pageId, "inspect");
  expect(inspect.status).toBe(200);
  const probe = (inspect.json.elements as Json[]).find(
    (e) => e.testid === "rac-replay-probe",
  );
  expect(probe, "the injected probe button appears in inspect").toBeTruthy();

  const click = await command(request, pageId, "click", {
    ref: probe!.ref,
  });
  expect(click.status, String(JSON.stringify(click.json))).toBe(200);

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector("#rac-replay-probe")
            ?.getAttribute("data-clicks") ?? "missing",
      ),
    )
    .toBe("1");
});

test("reload keeps the pageId under a fresh connection", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const pageId = await bridgePageId(page);
  const before = (await pages(request)).find((p) => p.pageId === pageId);
  expect(before?.status).toBe("ready");

  await page.reload();
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (globalThis as { __racPageId?: string }).__racPageId ?? "",
        ),
      { timeout: 20000 },
    )
    .toBe(pageId);
  const after = (await pages(request)).find((p) => p.pageId === pageId);
  expect(after?.status).toBe("ready");
  expect(after?.connectionId).not.toBe(before?.connectionId);

  // The replaced connection is rejected instead of silently answered.
  const old = await call(request, "POST", "/__rac/poll", {
    pageId,
    connectionId: before!.connectionId,
  });
  expect(old.status).toBe(409);
  expect(old.json.code).toBe("RAC-PAGE-DISCONNECTED");
});

test("commands never fall back after the chosen page closes", async ({
  page,
  request,
}) => {
  // The offline marker usually arrives via the client's pagehide beacon, but
  // browsers may drop it (Firefox does on programmatic close). The registry's
  // supported fallback is natural lease expiry: the plugin builds its
  // registry with staleMs 60000 and list() expires the stale entry lazily.
  // Wait out the full lease; beacons that do deliver end the wait early.
  test.setTimeout(90000);
  await page.goto("/");
  const chosen = await bridgePageId(page);
  const otherTab = await newConnectedPage(page);
  try {
    const other = await bridgePageId(otherTab);
    const otherUrl = otherTab.url();
    await page.close();

    await expect
      .poll(
        async () => {
          const record = (await pages(request)).find(
            (p) => p.pageId === chosen,
          );
          return record?.status;
        },
        { timeout: 70000, intervals: [1000, 5000] },
      )
      .toBe("offline");

    // The closed page is rejected; nothing is rerouted to the survivor.
    const result = await command(request, chosen, "dom", { ref: "x" });
    expect(result.status).toBe(409);
    expect(result.json.code).toBe("RAC-PAGE-DISCONNECTED");
    // The survivor's own browser session was never touched.
    expect(otherTab.url()).toBe(otherUrl);
    // The survivor stays fully usable.
    const survivor = await command(request, other, "inspect");
    expect(survivor.json.pageId).toBe(other);
  } finally {
    await otherTab.close();
  }
});

test("screenshots of unmanaged pages use an authorized current-tab capture without opening a substitute", async ({
  page,
  browserName,
}) => {
  // The picker stand-in still relies on Chromium's capture stack (Region
  // Capture's CropTarget/cropTo, ImageCapture, canvas.captureStream). Firefox
  // and WebKit reject the capture before an image is delivered; the real
  // authorization test below is Chromium-only for the same reason.
  test.skip(
    browserName !== "chromium",
    "Chromium Region Capture and ImageCapture are required",
  );
  // The shared 4174 dev server's registry is global: concurrent spec files
  // register and close pages while this test runs, so comparing page counts
  // there would flake. Run a private dev server with its own temp root,
  // cache and discovery directory — then "no substitute page appeared" is
  // provable exactly, and nothing outside this test's temp space is touched.
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const vite = await import("vite");
  const { reactAutoComponentsDevtools } =
    (await import("@zeroman.yang/react-auto-components-devtools/vite")) as {
      reactAutoComponentsDevtools: (options?: {
        enabled?: boolean;
        discoveryDir?: string;
      }) => unknown;
    };
  const tempRoot = mkdtempSync(join(tmpdir(), "rac-shot-"));
  let server: Awaited<ReturnType<typeof vite.createServer>> | undefined;
  try {
    // Minimal page: the screenshot path only needs a connected page client,
    // not the full demo app.
    writeFileSync(
      join(tempRoot, "index.html"),
      '<!doctype html><html><head><title>rac-shot-isolated</title></head><body><button aria-label="one">x</button></body></html>',
    );
    server = await vite.createServer({
      configFile: false,
      root: tempRoot,
      cacheDir: join(tempRoot, ".vite-cache"),
      plugins: [
        reactAutoComponentsDevtools({
          enabled: true,
          discoveryDir: join(tempRoot, "discovery"),
        }),
      ] as never,
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("isolated dev server did not listen on a port");
    const isolated = `http://127.0.0.1:${address.port}`;

    // Read ONLY this server's own discovery file from its temp directory.
    const isolatedAuth = async () => {
      const files = readdirSync(join(tempRoot, "discovery")).filter((name) =>
        name.endsWith(".json"),
      );
      expect(files, "discovery file for the isolated server").toHaveLength(1);
      const entry = JSON.parse(
        readFileSync(join(tempRoot, "discovery", files[0]), "utf8"),
      ) as Discovery;
      expect(entry.url).toBe(isolated);
      return { Authorization: `Bearer ${entry.token}` };
    };
    const isolatedPages = async () =>
      (await (
        await fetch(`${isolated}/__rac/pages`, {
          headers: await isolatedAuth(),
        })
      ).json()) as { pages: PageRecord[] };

    // Replace only the OS picker: the page still encodes and delivers a real
    // MediaStream frame through the bridge. The fake cropTo models Chromium's
    // self-capture check, including a different tab being selected.
    await page.addInitScript(() => {
      const state = globalThis as typeof globalThis & {
        captureOptions?: DisplayMediaStreamOptions;
        captureTrack?: MediaStreamTrack;
        wrongCapture?: boolean;
        denyCapture?: boolean;
        largeCapture?: boolean;
        holdNextCrop?: boolean;
        rejectPendingCrop?: () => void;
      };
      Object.defineProperty(globalThis, "CropTarget", {
        configurable: true,
        value: { fromElement: async () => ({}) },
      });
      Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
        configurable: true,
        value: async (options: DisplayMediaStreamOptions) => {
          state.captureOptions = options;
          if (state.denyCapture)
            throw new DOMException("Denied", "NotAllowedError");
          const canvas = document.createElement("canvas");
          canvas.width = state.largeCapture ? 900 : 640;
          canvas.height = state.largeCapture ? 600 : 480;
          const ctx = canvas.getContext("2d")!;
          const pixels = ctx.createImageData(canvas.width, canvas.height);
          let seed = 42;
          for (let i = 0; i < pixels.data.length; i += 4) {
            seed ^= seed << 13;
            seed ^= seed >>> 17;
            seed ^= seed << 5;
            pixels.data[i] = state.largeCapture ? seed & 255 : 40;
            pixels.data[i + 1] = state.largeCapture ? (seed >>> 8) & 255 : 119;
            pixels.data[i + 2] = state.largeCapture ? (seed >>> 16) & 255 : 187;
            pixels.data[i + 3] = 255;
          }
          const paint = () => {
            ctx.putImageData(pixels, 0, 0);
            const indicator = document
              .querySelector("[data-rac-devtools-toolbar]")
              ?.shadowRoot?.querySelector<HTMLElement>(".capture-indicator");
            if (!indicator || indicator.hidden) return;
            const bounds = indicator.getBoundingClientRect();
            const x = Math.floor(
              ((bounds.left + bounds.width / 2) * canvas.width) / innerWidth,
            );
            const y = Math.floor(
              ((bounds.top + bounds.height / 2) * canvas.height) / innerHeight,
            );
            ctx.fillStyle = getComputedStyle(indicator).backgroundColor;
            ctx.fillRect(x - 4, y - 4, 9, 9);
          };
          paint();
          const stream = canvas.captureStream(30);
          const track = stream.getVideoTracks()[0];
          const repaint = setInterval(() => {
            if (track.readyState !== "live") clearInterval(repaint);
            else paint();
          }, 50);
          Object.defineProperty(track, "cropTo", {
            value: async () => {
              if (state.holdNextCrop) {
                state.holdNextCrop = false;
                await new Promise<void>((_, reject) => {
                  state.rejectPendingCrop = () =>
                    reject(new DOMException("Old stream stopped"));
                });
              }
              if (state.wrongCapture) throw new DOMException("Wrong tab");
            },
          });
          state.captureTrack = track;
          return stream;
        },
      });
    });
    await page.goto(isolated);
    const pageId = await bridgePageId(page);
    const before = await isolatedPages();
    expect(before.pages.map((p) => p.pageId)).toEqual([pageId]);

    await page.getByRole("button", { name: "Open RAC DevTools" }).click();
    const toolbar = page.getByRole("toolbar", { name: "RAC DevTools" });
    await expect(toolbar).toBeVisible();
    await page.evaluate(() => {
      const control = document.createElement("button");
      control.setAttribute("aria-label", "app top action");
      control.textContent = "App action";
      control.style.cssText =
        "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:1";
      control.addEventListener("click", () => {
        control.dataset.clicked = "yes";
      });
      document.body.append(control);
    });
    await toolbar.getByRole("button", { name: "Hide", exact: true }).click();
    const appControl = page.getByRole("button", { name: "app top action" });
    await appControl.click();
    await expect(appControl).toHaveAttribute("data-clicked", "yes");
    await page.keyboard.press("Alt+Shift+D");
    await expect(toolbar).toBeVisible();
    await toolbar.getByRole("button", { name: "Inspect page" }).click();
    await expect(page.getByText('"title": "rac-shot-isolated"')).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();
    await page.evaluate(() => console.warn("rac-toolbar-warning"));
    await toolbar.getByRole("button", { name: "Console" }).click();
    await expect(page.getByText(/rac-toolbar-warning/)).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();
    await toolbar.getByRole("button", { name: "Minimize" }).click();

    const shotRequest = fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth() },
    );
    const share = toolbar.getByRole("button", { name: "Authorize screenshot" });
    await expect(share).toBeVisible({ timeout: 5000 });
    // Waiting for a real user's screen-share decision must not stall normal
    // inspection or interactions on the same connection.
    const inspection = await fetch(
      `${isolated}/__rac/inspect?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth(), signal: AbortSignal.timeout(4000) },
    );
    expect(inspection.status).toBe(200);
    await share.click();
    const shot = await shotRequest;
    expect(shot.status, shot.status === 200 ? "" : await shot.text()).toBe(200);
    expect(shot.headers.get("content-type")).toBe("image/png");
    expect(shot.headers.get("x-rac-page-id")).toBe(pageId);
    const png = Buffer.from(await shot.arrayBuffer());
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
    expect(png.readUInt32BE(16)).toBe(640);
    expect(png.readUInt32BE(20)).toBe(480);
    expect(
      await page.evaluate(
        () =>
          (
            globalThis as typeof globalThis & {
              captureOptions?: unknown;
            }
          ).captureOptions,
      ),
    ).toMatchObject({
      video: true,
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      surfaceSwitching: "exclude",
    });
    expect(
      await page.evaluate(
        () =>
          (
            globalThis as typeof globalThis & {
              captureTrack?: MediaStreamTrack;
            }
          ).captureTrack?.readyState,
      ),
    ).toBe("live");
    const stop = toolbar.getByRole("button", { name: "Stop sharing" });
    await expect(stop).toBeVisible();
    await toolbar.getByRole("button", { name: "Test screenshot" }).click();
    await expect(
      page.getByRole("img", { name: "Screenshot preview" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();

    // A delayed failure from an old sharing session must not stop a newly
    // authorized stream on the same page.
    await page.evaluate(() => {
      (
        globalThis as typeof globalThis & { holdNextCrop?: boolean }
      ).holdNextCrop = true;
    });
    const oldRequest = fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth() },
    );
    await page.waitForFunction(
      () =>
        typeof (
          globalThis as typeof globalThis & {
            rejectPendingCrop?: () => void;
          }
        ).rejectPendingCrop === "function",
    );
    await stop.click();
    await share.click();
    await expect(stop).toBeVisible();
    await page.evaluate(() => {
      (
        globalThis as typeof globalThis & { rejectPendingCrop: () => void }
      ).rejectPendingCrop();
    });
    const old = await oldRequest;
    expect(old.status).toBe(409);
    expect(
      await page.evaluate(
        () =>
          (
            globalThis as typeof globalThis & {
              captureTrack?: MediaStreamTrack;
            }
          ).captureTrack?.readyState,
      ),
    ).toBe("live");
    await stop.click();
    expect(
      await page.evaluate(
        () =>
          (
            globalThis as typeof globalThis & {
              captureTrack?: MediaStreamTrack;
            }
          ).captureTrack?.readyState,
      ),
    ).toBe("ended");

    // Screenshots use a separate bounded binary route and are not truncated by
    // the much smaller JSON command-result limit.
    await page.evaluate(() => {
      (
        globalThis as typeof globalThis & { largeCapture?: boolean }
      ).largeCapture = true;
    });
    const largeRequest = fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth() },
    );
    await share.click();
    const large = await largeRequest;
    expect(large.status, large.status === 200 ? "" : await large.text()).toBe(
      200,
    );
    expect((await large.arrayBuffer()).byteLength).toBeGreaterThan(512 * 1024);
    // Even if the browser lets the user switch surfaces despite the hint,
    // a later capture must re-verify the active stream before returning it.
    await page.evaluate(() => {
      (
        globalThis as typeof globalThis & { wrongCapture?: boolean }
      ).wrongCapture = true;
    });
    const switched = await fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth() },
    );
    expect(switched.status).toBe(409);
    expect(((await switched.json()) as Json).code).toBe(
      "RAC-DEVTOOLS-SCREENSHOT",
    );
    await expect(share).toBeVisible();

    // The browser's picker can still select another tab or window. Refuse it
    // instead of returning an image attributed to the requested page.
    await page.evaluate(() => {
      (
        globalThis as typeof globalThis & { wrongCapture?: boolean }
      ).wrongCapture = true;
    });
    const wrongRequest = fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth() },
    );
    await expect(share).toBeVisible({ timeout: 5000 });
    await share.click();
    const wrong = await wrongRequest;
    expect(wrong.status).toBe(409);
    expect(((await wrong.json()) as Json).code).toBe("RAC-DEVTOOLS-SCREENSHOT");
    expect(
      await page.evaluate(
        () =>
          (
            globalThis as typeof globalThis & {
              captureTrack?: MediaStreamTrack;
            }
          ).captureTrack?.readyState,
      ),
    ).toBe("ended");

    await page.evaluate(() => {
      const state = globalThis as typeof globalThis & {
        wrongCapture?: boolean;
        denyCapture?: boolean;
      };
      state.wrongCapture = false;
      state.denyCapture = true;
    });
    const deniedRequest = fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      { headers: await isolatedAuth() },
    );
    await share.click();
    const denied = await deniedRequest;
    expect(denied.status).toBe(409);
    expect(((await denied.json()) as Json).code).toBe(
      "RAC-DEVTOOLS-SCREENSHOT",
    );

    const full = await fetch(
      `${isolated}/__rac/shot?pageId=${encodeURIComponent(pageId)}&full=1`,
      { headers: await isolatedAuth() },
    );
    expect(full.status).toBe(409);
    expect(((await full.json()) as Json).code).toBe("RAC-DEVTOOLS-SCREENSHOT");
    await expect(share).toBeVisible();

    // No substitute page was created behind the caller's back: the private
    // registry still holds exactly this page, on the same connection.
    const after = await isolatedPages();
    expect(after.pages.map((p) => p.pageId)).toEqual([pageId]);
    expect(after.pages[0].connectionId).toBe(before.pages[0].connectionId);
    expect(after.pages[0].status).toBe("ready");
  } finally {
    await server?.close();
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("managed pages open headless and shot the exact page with its state", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  await page.goto("/");
  await bridgePageId(page);

  const opened = await call(request, "POST", "/__rac/open", {
    headless: true,
  });
  expect(opened.status, String(JSON.stringify(opened.json))).toBe(200);
  const managedId = opened.json.pageId as string;
  expect(managedId).toBeTruthy();

  await command(request, managedId, "goto", { target: "form:component" });
  const inspect = await command(request, managedId, "inspect");
  const field = (inspect.json.elements as Json[]).find(
    (e) =>
      e.role === "textbox" &&
      !e.disabled &&
      (e.actions as string[]).includes("fill"),
  );
  expect(field, "an editable textbox on the managed page").toBeTruthy();
  const ref = field!.ref as string;

  const fill = await command(request, managedId, "fill", {
    ref,
    value: "RAC-SHOT-STATE",
  });
  expect(fill.status, String(JSON.stringify(fill.json))).toBe(200);

  const shot = await request.fetch(
    `/__rac/shot?pageId=${encodeURIComponent(managedId)}`,
    { headers: await auth() },
  );
  expect(shot.status()).toBe(200);
  expect(shot.headers()["content-type"]).toBe("image/png");
  expect(shot.headers()["x-rac-page-id"]).toBe(managedId);
  const body = await shot.body();
  expect(body.subarray(0, 4).toString("binary")).toBe("\u0089PNG");

  // The exact page kept its temporary input state across the capture.
  const dom = await command(request, managedId, "dom", { ref });
  expect((dom.json.data as { value?: string })?.value).toBe("RAC-SHOT-STATE");

  // Disconnect so the extra ready page cannot leak into later expectations.
  const record = (await pages(request)).find((p) => p.pageId === managedId);
  if (record) await disconnect(request, record);
});

test("the toolbar backdrop does not apply the host page's blur", async ({
  page,
}) => {
  await page.goto("/");
  await bridgePageId(page);
  await page.evaluate(() => {
    const marker = document.createElement("div");
    marker.style.cssText =
      "position:fixed;top:80px;left:0;width:200px;height:40px;z-index:2147483646;background:linear-gradient(to right, rgb(240,10,200) 0 100px, rgb(10,220,20) 100px 200px)";
    document.body.append(marker);
    const style = document.createElement("style");
    style.textContent = "::backdrop { backdrop-filter: blur(5px) }";
    document.head.append(style);
  });
  const png = await page.screenshot();
  const pixel = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (character) =>
      character.charCodeAt(0),
    );
    const image = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    // Playwright's WebKit snapshots at device scale (2x) even with the default
    // scale: "css"; map the CSS-pixel sample point into the bitmap instead of
    // assuming one image pixel per CSS pixel.
    const x = Math.round((98 * image.width) / window.innerWidth);
    const y = Math.round((95 * image.height) / window.innerHeight);
    const result = Array.from(context.getImageData(x, y, 1, 1).data);
    image.close();
    return result;
  }, png.toString("base64"));
  expect(pixel[0]).toBeGreaterThan(230);
  expect(pixel[1]).toBeLessThan(20);
});

test("the toolbar returns after a shadow modal's host is removed", async ({
  page,
}) => {
  await page.goto("/");
  await bridgePageId(page);
  await page.evaluate(() => {
    const shell = document.createElement("div");
    shell.id = "removed-shadow-modal";
    document.body.append(shell);
    const root = shell.attachShadow({ mode: "open" });
    const dialog = document.createElement("dialog");
    dialog.textContent = "Shadow modal";
    root.append(dialog);
    dialog.showModal();
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(
          document
            .querySelector("#removed-shadow-modal")!
            .shadowRoot!.querySelector("dialog [data-rac-devtools-toolbar]"),
        ),
      ),
    )
    .toBe(true);
  await page.evaluate(() =>
    document.querySelector("#removed-shadow-modal")!.remove(),
  );
  await expect(
    page.getByRole("button", { name: "Open RAC DevTools" }),
  ).toBeVisible({
    timeout: 3000,
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector("[data-rac-devtools-toolbar]")
            ?.parentElement === document.documentElement,
      ),
    )
    .toBe(true);
});

test("Chromium can authorize and capture its own tab without a Playwright connection", async ({
  request,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Chromium Region Capture is required");
  test.setTimeout(60000);
  const browser = await chromium.launch({
    channel: "chromium",
    headless: true,
    args: ["--auto-accept-this-tab-capture"],
  });
  try {
    const tab = await browser.newPage();
    await tab.goto("http://127.0.0.1:4174/");
    const pageId = await bridgePageId(tab);
    await tab.evaluate(() => {
      const marker = document.createElement("div");
      marker.setAttribute("data-capture-marker", "");
      marker.style.cssText =
        "position:fixed;top:80px;left:0;width:100px;height:40px;background:rgb(240,10,200);z-index:2147483646";
      document.body.append(marker);
    });
    const readPixel = (png: Buffer) =>
      tab.evaluate(async (data) => {
        const bytes = Uint8Array.from(atob(data), (character) =>
          character.charCodeAt(0),
        );
        const image = await createImageBitmap(
          new Blob([bytes], { type: "image/png" }),
        );
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        const result = Array.from(context.getImageData(30, 95, 1, 1).data);
        image.close();
        return result;
      }, png.toString("base64"));
    // A host application's global backdrop style must not tint the page
    // merely because the DevTools toolbar is a top-layer popover.
    await tab.addStyleTag({
      content: "::backdrop { background: rgba(0,0,0,.5) }",
    });
    const pagePixel = await readPixel(await tab.screenshot());
    expect(pagePixel[0]).toBeGreaterThan(200);
    expect(pagePixel[1]).toBeLessThan(50);
    const launcher = tab.getByRole("button", { name: "Open RAC DevTools" });
    await launcher.click();
    const toolbar = tab.getByRole("toolbar", { name: "RAC DevTools" });
    await toolbar.getByRole("button", { name: "Authorize screenshot" }).click();
    await expect(
      toolbar.getByRole("button", { name: "Stop sharing" }),
    ).toBeVisible({ timeout: 10000 });
    await toolbar.getByRole("button", { name: "Minimize" }).click();
    for (let attempt = 0; attempt < 4; attempt++) {
      await tab.evaluate((number) => {
        const marker = document.querySelector<HTMLElement>(
          "[data-capture-marker]",
        )!;
        marker.style.background =
          number % 2 ? "rgb(10,220,20)" : "rgb(240,10,200)";
      }, attempt);
      const shot = await request.get(
        `/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
        { headers: await auth(), timeout: 15000 },
      );
      expect(
        shot.status(),
        shot.status() === 200 ? "" : await shot.text(),
      ).toBe(200);
      const png = await shot.body();
      expect(png.subarray(0, 8)).toEqual(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );
      const pixel = await readPixel(png);
      if (attempt % 2) {
        expect(pixel[0]).toBeLessThan(50);
        expect(pixel[1]).toBeGreaterThan(170);
      } else {
        expect(pixel[0]).toBeGreaterThan(200);
        expect(pixel[1]).toBeLessThan(50);
        expect(pixel[2]).toBeGreaterThan(160);
      }
    }
    await launcher.click();
    await toolbar.getByRole("button", { name: "Stop sharing" }).click();
    await toolbar.getByRole("button", { name: "Minimize" }).click();

    // Native modal dialogs occupy the browser's top layer and make the rest
    // of the document inert. The toolbar must remain usable above them.
    await tab.evaluate(() => {
      const dialog = document.createElement("dialog");
      dialog.textContent = "Native modal";
      dialog.style.transform = "translateX(10px)";
      document.body.append(dialog);
      dialog.showModal();
    });
    await launcher.click();
    await toolbar.getByRole("button", { name: "Authorize screenshot" }).click();
    await expect(
      toolbar.getByRole("button", { name: "Stop sharing" }),
    ).toBeVisible({ timeout: 10000 });
    const modalShot = await request.get(
      `/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      {
        headers: await auth(),
        timeout: 15000,
      },
    );
    expect(
      modalShot.status(),
      modalShot.status() === 200 ? "" : await modalShot.text(),
    ).toBe(200);
    await tab.evaluate(() => document.querySelector("dialog")!.close());
    const afterModal = await request.get(
      `/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      {
        headers: await auth(),
        timeout: 15000,
      },
    );
    expect(
      afterModal.status(),
      afterModal.status() === 200 ? "" : await afterModal.text(),
    ).toBe(200);
    await tab.evaluate(() => {
      const popup = document.createElement("div");
      popup.id = "native-capture-popover";
      popup.setAttribute("popover", "manual");
      popup.style.cssText =
        "position:fixed;inset:0;width:100vw;height:100vh;background:#999";
      document.body.append(popup);
      popup.showPopover();
    });
    const popoverShot = await request.get(
      `/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      {
        headers: await auth(),
        timeout: 15000,
      },
    );
    expect(
      popoverShot.status(),
      popoverShot.status() === 200 ? "" : await popoverShot.text(),
    ).toBe(200);
    expect(
      await tab.evaluate(() =>
        document
          .querySelector("#native-capture-popover")!
          .matches(":popover-open"),
      ),
    ).toBe(true);
    await tab.evaluate(() =>
      document
        .querySelector<HTMLElement>("#native-capture-popover")!
        .hidePopover(),
    );
    await toolbar.getByRole("button", { name: "Stop sharing" }).click();
    await toolbar.getByRole("button", { name: "Minimize" }).click();

    // An open shadow root can contain its own native modal and popover.
    await tab.evaluate(() => {
      const shell = document.createElement("div");
      shell.id = "shadow-capture-shell";
      document.body.append(shell);
      const root = shell.attachShadow({ mode: "open" });
      const dialog = document.createElement("dialog");
      dialog.textContent = "Shadow modal";
      dialog.style.transform = "translateX(10px)";
      root.append(dialog);
      dialog.showModal();
    });
    await launcher.click();
    await toolbar.getByRole("button", { name: "Authorize screenshot" }).click();
    await expect(
      toolbar.getByRole("button", { name: "Stop sharing" }),
    ).toBeVisible({ timeout: 10000 });
    const shadowModalShot = await request.get(
      `/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      {
        headers: await auth(),
        timeout: 15000,
      },
    );
    expect(
      shadowModalShot.status(),
      shadowModalShot.status() === 200 ? "" : await shadowModalShot.text(),
    ).toBe(200);
    await tab.evaluate(() =>
      document
        .querySelector("#shadow-capture-shell")!
        .shadowRoot!.querySelector("dialog")!
        .close(),
    );
    await tab.evaluate(() => {
      const root = document.querySelector("#shadow-capture-shell")!.shadowRoot!;
      const popup = document.createElement("div");
      popup.id = "shadow-capture-popover";
      popup.setAttribute("popover", "auto");
      popup.style.cssText =
        "position:fixed;inset:0;width:100vw;height:100vh;background:#999";
      root.append(popup);
      popup.showPopover();
    });
    const shadowPopoverShot = await request.get(
      `/__rac/shot?pageId=${encodeURIComponent(pageId)}`,
      {
        headers: await auth(),
        timeout: 15000,
      },
    );
    expect(
      shadowPopoverShot.status(),
      shadowPopoverShot.status() === 200 ? "" : await shadowPopoverShot.text(),
    ).toBe(200);
    expect(
      await tab.evaluate(() =>
        document
          .querySelector("#shadow-capture-shell")!
          .shadowRoot!.querySelector("#shadow-capture-popover")!
          .matches(":popover-open"),
      ),
    ).toBe(true);
    await toolbar.getByRole("button", { name: "Stop sharing" }).click();
  } finally {
    await browser.close();
  }
});
