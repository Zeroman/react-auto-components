import { afterEach, describe, expect, test } from "vitest";
// Review round: boundary regressions beyond the first audit fix.
// Source imports like devtools.test.ts; logs in review-red/review-green.
import { PageRegistry } from "../packages/devtools/src/registry";
import { createPageDriver } from "../packages/devtools/src/page";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// jsdom layout stub (same rationale as audit-devtools.test.ts).
const originalRects = Element.prototype.getClientRects;
const laidOut = (el: Element) => {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.hasAttribute("hidden")) return false;
    if (node instanceof HTMLElement && node.style.display === "none")
      return false;
  }
  return true;
};
import { beforeEach } from "vitest";
beforeEach(() => {
  const stub = function (this: Element) {
    return laidOut(this) ? [{ width: 8, height: 8 }] : [];
  } as unknown as typeof Element.prototype.getClientRects;
  Element.prototype.getClientRects = stub;
});
afterEach(() => {
  Element.prototype.getClientRects = originalRects;
  document.body.innerHTML = "";
});

describe("exact poll waiter cancellation", () => {
  test("an old response closing after a newer poll parks leaves the newest waiter intact", async () => {
    const registry = new PageRegistry();
    const page = registry.connect({
      pageId: "p1",
      title: "A",
      url: "http://a",
    });

    const oldPoll = registry.beginPoll("p1", page.connectionId);
    // The client retries: the old waiter is replaced by a newer parked poll.
    const newPoll = registry.beginPoll("p1", page.connectionId);
    await expect(oldPoll.promise).resolves.toBeNull();

    // The OLD response's close arrives after the newer poll parked.
    oldPoll.cancel();
    let newWoken: unknown = "parked";
    newPoll.promise.then((value) => {
      newWoken = value;
    });
    await sleep(20);
    expect(newWoken).toBe("parked");

    // The newest waiter is still the delivery target, exactly once.
    const pending = registry.command("p1", "click", { ref: "r1" });
    const delivered = await newPoll.promise;
    expect(delivered?.cmd).toBe("click");
    // A late close of either stale response must not conjure a second
    // delivery or drop the queued command.
    oldPoll.cancel();
    await registry.result("p1", page.connectionId, {
      id: delivered!.id,
      ok: true,
      data: "done",
    });
    await expect(pending).resolves.toBe("done");
    expect(registry.list()[0].status).toBe("ready");
  });

  test("cancel is inert after its own waiter already resolved", async () => {
    // Short staleMs keeps the idle long-poll deadline brief.
    const registry = new PageRegistry({ timeoutMs: 1000, staleMs: 500 });
    const page = registry.connect({
      pageId: "p1",
      title: "A",
      url: "http://a",
    });
    const first = registry.beginPoll("p1", page.connectionId);
    first.cancel();
    await expect(first.promise).resolves.toBeNull();
    // Cancellation after resolution must not disturb later waiters.
    const second = registry.beginPoll("p1", page.connectionId);
    let woken: unknown = "parked";
    second.promise.then((v) => {
      woken = v;
    });
    first.cancel();
    await sleep(20);
    expect(woken).toBe("parked");
    const delivered = await second.promise;
    expect(delivered).toBeNull();
  });
});

describe("component ownership and fields", () => {
  const inspect = async (markup: string) => {
    document.body.innerHTML = markup;
    const driver = createPageDriver(false);
    return (await driver.execute("inspect")) as {
      elements: Record<string, unknown>[];
      components: { type: string; name: string; fields: string[] }[];
    };
  };

  test("nested real components survive and fields follow the nearest owner", async () => {
    const snapshot = await inspect(`
      <div class="auto-tabs" aria-label="Tabs">
        <div class="auto-table" aria-label="Table">
          <button aria-label="TableBtn">t</button>
          <div class="auto-search" aria-label="Search">
            <form class="auto-form"><input name="q" aria-label="Query"></form>
          </div>
        </div>
        <form class="auto-form" aria-label="RealForm">
          <input name="b" aria-label="Field B">
        </form>
      </div>`);
    const types = snapshot.components.map((c) => c.type).sort();
    // Ghost AutoSearch-internal form suppressed; every real group kept.
    expect(types).toEqual(["AutoForm", "AutoSearch", "AutoTable", "AutoTabs"]);

    const componentOfField = (label: string) => {
      const el = snapshot.elements.find((e) => e.name === label);
      expect(el, label).toBeTruthy();
      const owner = snapshot.components.find((c) =>
        c.fields.includes(el!.ref as string),
      );
      return owner?.type;
    };
    expect(componentOfField("Query")).toBe("AutoSearch");
    expect(componentOfField("TableBtn")).toBe("AutoTable");
    expect(componentOfField("Field B")).toBe("AutoForm");

    // Fields partition: each field ref listed by exactly one component.
    const allRefs = snapshot.components.flatMap((c) => c.fields);
    expect(new Set(allRefs).size).toBe(allRefs.length);
    // No ancestor hoists descendants' fields into itself.
    const tabs = snapshot.components.find((c) => c.type === "AutoTabs")!;
    expect(tabs.fields).toEqual([]);
  });
});

describe("input roles", () => {
  test("number, range and search inputs map to precise roles", async () => {
    document.body.innerHTML = `
      <input type="number" aria-label="N">
      <input type="range" aria-label="R">
      <input type="search" aria-label="S">
      <input type="tel" aria-label="P">`;
    const driver = createPageDriver(false);
    const snapshot = (await driver.execute("inspect")) as {
      elements: { name: string; role: string }[];
    };
    const roleOf = (label: string) =>
      snapshot.elements.find((e) => e.name === label)?.role;
    expect(roleOf("N")).toBe("spinbutton");
    expect(roleOf("R")).toBe("slider");
    expect(roleOf("S")).toBe("searchbox");
    expect(roleOf("P")).toBe("textbox");
  });
});

describe("semantic component reads", () => {
  test("scopes before truncation and rejects ambiguous or expired references", async () => {
    document.body.innerHTML = `
      ${"<button>outside</button>".repeat(301)}
      <form class="auto-form" data-testid="same"></form>
      <form class="auto-form" data-testid="same">
        <div data-field="budget" data-field-type="number" data-field-required="true">
          <label>Budget</label><input type="number" min="0" value="12345">
        </div>
        <div hidden data-field="private"></div>
      </form>`;
    const driver = createPageDriver();
    const list = (await driver.execute("components")) as {
      components: { ref: string }[];
    };
    expect(JSON.stringify(list)).not.toContain("12345");
    await expect(
      driver.execute("describe", { component: "same" }),
    ).rejects.toMatchObject({ code: "RAC-DEVTOOLS-INPUT" });
    const component = list.components[1].ref;
    const description = (await driver.execute("describe", { component })) as {
      ref: string;
    };
    expect(description).toMatchObject({
      fields: [{ key: "budget", type: "number", required: true, min: "0" }],
    });
    expect(JSON.stringify(description)).not.toContain("12345");
    await expect(
      driver.execute("inspect", { component }),
    ).rejects.toMatchObject({ code: "RAC-DEVTOOLS-INPUT" });
    expect(
      await driver.execute("inspect", { component: description.ref }),
    ).toMatchObject({
      truncated: false,
      elements: [{ tag: "form" }, { field: "budget", value: "12345" }],
    });
  });
  test("reports rendered table state without taking ownership of search fields", async () => {
    document.body.innerHTML = `<section class="auto-table" data-testid="rac-table-orders" data-row-key="id">
      <section class="auto-search"><form class="auto-form"><div data-field="status"><input></div></form></section>
      <div class="auto-table-scroll" aria-busy="true"><table>
      <thead><tr><th data-column-key="amount">Amount</th></tr></thead>
      <tbody><tr data-row-id="42"><td><button data-testid="rac-edit-42">Edit</button><button disabled data-testid="rac-delete-42">Delete</button></td></tr></tbody>
      </table></div></section>`;
    const driver = createPageDriver();
    const component = "rac-table-orders";
    expect(await driver.execute("describe", { component })).toMatchObject({
      fields: [],
      children: [{ type: "AutoSearch" }],
      controls: ["edit"],
      renderedRows: 1,
      columns: ["amount"],
      loading: true,
      rowKey: "id",
    });
    expect(await driver.execute("inspect", { component })).toMatchObject({
      elements: [{ rowId: "42" }, { rowId: "42", disabled: true }],
    });
  });
});

test("keyed actions refuse hidden, disabled, ambiguous, nested and stale controls", async () => {
  document.body.innerHTML = `<section class="auto-search"><form class="auto-form">
  <div data-field="ok"><input></div>
  <div data-field="secret" hidden><input></div>
  <div data-field="locked"><input disabled></div>
  <div data-field="multiple"><input><input></div>
  <div data-field="password"><input type="password"></div>
  <div class="auto-dialog"><div data-field="nested"><input></div></div>
  <button type="button" disabled data-testid="rac-search">Apply</button>
  </form></section>`;
  const driver = createPageDriver();
  const result = (await driver.execute("components")) as {
    components: { type: string; ref: string }[];
  };
  const ref = result.components.find((c) => c.type === "AutoSearch")!.ref;
  const set = (field: string) =>
    driver.execute("set-field", { ref, field, value: "changed" });
  for (const key of [
    "secret",
    "locked",
    "multiple",
    "password",
    "nested",
    "missing",
  ])
    await expect(set(key)).rejects.toMatchObject({ code: "RAC-PAGE-ACTION" });
  expect(
    Array.from(document.querySelectorAll("input")).every((i) => !i.value),
  ).toBe(true);
  await expect(
    driver.execute("search", { ref, action: "apply" }),
  ).rejects.toMatchObject({ code: "RAC-PAGE-ACTION" });
  await expect(set("ok")).resolves.toEqual({ executed: true });
  await driver.execute("inspect");
  await expect(set("ok")).rejects.toMatchObject({ code: "RAC-PAGE-REF" });
});

test("table row commands refuse duplicate IDs, loading state and a changed table", async () => {
  document.body.innerHTML = `<section class="auto-table" data-testid="rac-table-a" data-load-state="ready" data-total="2" data-page-index="0" data-page-size="10">
  <table><tbody><tr data-row-id="x"><td data-column-key="title">Visible</td>
  <td data-column-key="secret" hidden>Hidden</td>
  <td><div class="auto-row-actions"><button data-testid="rac-edit-x">edit</button></div></td></tr>
  <tr data-row-id="x"><td>duplicate</td></tr></tbody></table></section>`;
  const driver = createPageDriver();
  const root = document.querySelector("section")!;
  const result = (await driver.execute("components")) as {
    components: { ref: string }[];
  };
  const ref = result.components[0].ref;
  const action = (action: string) =>
    driver.execute("table", { ref, action, rowId: "x" });
  let clicks = 0;
  root.querySelector("button")!.onclick = () => {
    clicks++;
  };
  await expect(action("edit")).rejects.toMatchObject({
    code: "RAC-PAGE-ACTION",
  });
  root.querySelector("tr:last-child")!.remove();
  expect(await action("get")).toMatchObject({
    found: true,
    cells: [{ key: "title", text: "Visible" }],
  });
  root.dataset.loadState = "loading";
  await expect(action("edit")).rejects.toMatchObject({
    code: "RAC-PAGE-ACTION",
  });
  root.dataset.loadState = "ready";
  root.dataset.testid = "rac-table-b";
  await expect(action("edit")).rejects.toMatchObject({
    code: "RAC-PAGE-ACTION",
  });
  expect(clicks).toBe(0);
});

test("dialog commands bind to the inspected record and report callback rejection once", async () => {
  document.body.innerHTML = `<div data-testid="rac-dialog"><footer>
    <span hidden data-table-id="projects" data-table-action="edit" data-table-row="12" data-available="true"></span>
    <button data-testid="rac-ok">Save</button>
    <button data-testid="rac-cancel">Cancel</button>
  </footer></div>`;
  const root = document.querySelector("div")!;
  let clicks = 0;
  root.querySelector("button")!.onclick = () => {
    clicks++;
    root.dispatchEvent(
      new CustomEvent("rac:table-result", { detail: "rejected" }),
    );
  };
  const driver = createPageDriver();
  const result = (await driver.execute("components")) as {
    components: { ref: string }[];
  };
  const ref = result.components[0].ref;
  const save = () => driver.execute("table", { ref, action: "save" });
  expect(await save()).toMatchObject({
    outcome: "rejected",
    operation: "edit",
    rowId: "12",
  });
  root.querySelector("span")!.dataset.tableRow = "13";
  await expect(save()).rejects.toMatchObject({ code: "RAC-PAGE-ACTION" });
  expect(clicks).toBe(1);
});

test("patch validates scalar values, applies dependencies in order and stops before later fields", async () => {
  document.body.innerHTML = `<form class="auto-form">
  <div data-field="enabled"><input type="checkbox"></div>
  <div data-field="code" hidden><input></div>
  <div data-field="later"><input></div></form>`;
  const [toggle, code, later] = document.querySelectorAll("input");
  toggle.onchange = () => {
    code.parentElement!.hidden = false;
  };
  const driver = createPageDriver();
  const result = (await driver.execute("components")) as {
    components: { ref: string }[];
  };
  const ref = result.components[0].ref;
  await expect(
    driver.execute("patch", { ref, values: { enabled: true, code: {} } }),
  ).rejects.toMatchObject({ code: "RAC-DEVTOOLS-INPUT" });
  expect(toggle.checked).toBe(false);
  expect(
    await driver.execute("patch", {
      ref,
      values: { enabled: true, code: 42, missing: "x", later: "skip" },
    }),
  ).toMatchObject({
    outcome: "stopped",
    applied: ["enabled", "code"],
    field: "missing",
    code: "RAC-PAGE-ACTION",
  });
  expect(code.value).toBe("42");
  expect(later.value).toBe("");
});

test("table wait-for waits through loading, preserves duplicate matches and never changes page", async () => {
  document.body.innerHTML = `<section class="auto-table" data-load-state="loading">
  <table><thead><tr><th data-column-key="name">Name</th></tr></thead>
  <tbody><tr data-row-id="a"><td data-column-key="name">Atlas</td></tr>
  <tr data-row-id="b"><td data-column-key="name">Atlas</td></tr>
  <tr data-row-id="c" hidden><td data-column-key="name">Atlas</td></tr></tbody></table></section>`;
  const driver = createPageDriver();
  const result = (await driver.execute("components")) as {
    components: { ref: string }[];
  };
  const ref = result.components[0].ref;
  const find = (action: string, text: string, timeout = 500) =>
    driver.execute("table", { ref, action, column: "name", text, timeout });
  const waiting = find("wait-for", "Atlas");
  document.querySelector("section")!.dataset.loadState = "ready";
  expect(await waiting).toEqual({
    count: 2,
    rowIds: ["a", "b"],
    truncated: false,
  });
  expect(await find("find", "At")).toMatchObject({ count: 0 });
  await expect(find("wait-for", "none", 5)).rejects.toMatchObject({
    code: "RAC-DEVTOOLS-TIMEOUT",
  });
  const expired = find("wait-for", "none");
  await driver.execute("inspect");
  await expect(expired).rejects.toMatchObject({ code: "RAC-PAGE-REF" });
});
