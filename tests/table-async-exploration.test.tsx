import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  AutoConfigProvider,
  AutoTable,
  createAutoAccess,
  type DataSource,
} from "../src";

type Row = { id: string; secret: string };
const row = (id: string) => ({ id, secret: "private-" + id });
const props = {
  id: "async",
  rowKey: "id",
  virtual: false,
  persistence: false,
  columns: [{ key: "id" }, { key: "secret", permissions: ["read"] }],
} as const;

// Deliberately ignore cancellation so even aborted requests can finish out of order.
function requests() {
  const calls: { signal: AbortSignal; finish: (fail: boolean) => void }[] = [];
  const source: DataSource<Row> = (_, { signal }) =>
    new Promise((resolve, reject) => {
      const id = "row-" + calls.length;
      calls.push({
        signal,
        finish: (fail) =>
          fail
            ? reject(new Error("failure-" + id))
            : resolve({ rows: [row(id)], total: 1 }),
      });
    });
  return { calls, source };
}
beforeEach(() => {
  vi.stubGlobal("__racPageId", "test-page");
});
afterEach(() => vi.unstubAllGlobals());

function command(action: "apply" | "verify", receipt?: string) {
  const detail = {
    keys: ["id", "secret"],
    candidate: { sort: [{ id: "id", desc: true }] },
    receipt,
    result: undefined as { receipt?: string; outcome: string } | undefined,
  };
  screen
    .getByTestId("rac-table-async")
    .dispatchEvent(new CustomEvent("rac:table-" + action, { detail }));
  return detail.result!;
}
function check(status: string, id?: string) {
  const table = screen.getByTestId("rac-table-async");
  expect(table.dataset.loadState).toBe(status);
  expect(table.querySelector(".auto-table-scroll")).toHaveAttribute(
    "aria-busy",
    String(status === "loading"),
  );
  expect(
    Array.from(table.querySelectorAll("tr[data-row-id]"), (r) =>
      r.getAttribute("data-row-id"),
    ),
  ).toEqual(id ? [id] : []);
  if (status !== "error") expect(screen.queryByRole("alert")).toBeNull();
}

// All 3! completion orders crossed with all 2^3 success/error combinations.
const schedules = ["012", "021", "102", "120", "201", "210"].flatMap((order) =>
  Array.from({ length: 8 }, (_, mask) => ({ order, mask })),
);
test.each(schedules)(
  "remote schedule $order with rejection mask $mask",
  async ({ order, mask }) => {
    const { calls, source } = requests();
    const other: DataSource<Row> = (q, c) => source(q, c);
    const view = render(<AutoTable<Row> {...props} dataSource={source} />);
    await act(async () => {});
    await act(async () =>
      view.rerender(<AutoTable<Row> {...props} dataSource={other} />),
    );
    let receipt: string | undefined;
    await act(async () => {
      receipt = command("apply").receipt;
    });
    expect(calls.map((c) => c.signal.aborted)).toEqual([true, true, false]);
    let status = "loading";
    for (const digit of order) {
      const index = Number(digit);
      const fail = !!(mask & (1 << index));
      await act(async () => calls[index].finish(fail));
      if (index === 2) status = fail ? "error" : "ready";
      check(status, status === "ready" ? "row-2" : undefined);
      if (status === "error")
        expect(screen.getByRole("alert")).toHaveTextContent("failure-row-2");
      expect(command("verify", receipt).outcome).toBe(status);
    }
    expect(calls).toHaveLength(3);
  },
);

test.each(["pending", "failed"] as const)(
  "switch to local while remote is %s",
  async (phase) => {
    const { source, calls } = requests();
    const view = render(<AutoTable<Row> {...props} dataSource={source} />);
    await act(async () => {});
    if (phase === "failed") await act(async () => calls[0].finish(true));
    view.rerender(<AutoTable<Row> {...props} data={[row("local")]} />);
    expect(calls[0].signal.aborted).toBe(true);
    check("ready", "local");
    if (phase === "pending") await act(async () => calls[0].finish(false));
    check("ready", "local");
  },
);

test("cancel before the scheduled loader starts", async () => {
  const { source, calls } = requests();
  const view = render(<AutoTable<Row> {...props} dataSource={source} />);
  view.unmount();
  await act(async () => {});
  expect(calls).toHaveLength(0);
});

test("revoked columns stay hidden when the pending response arrives", async () => {
  const { source, calls } = requests();
  const access = createAutoAccess({ permissions: ["read"] });
  render(
    <AutoConfigProvider config={{ access }}>
      <AutoTable<Row> {...props} dataSource={source} />
    </AutoConfigProvider>,
  );
  await act(async () => {});
  expect(screen.getByText("secret")).toBeVisible();
  act(() => access.setState({ permissions: [] }));
  await act(async () => calls[0].finish(false));
  check("ready", "row-0");
  expect(screen.queryByText("private-row-0")).toBeNull();
  expect(screen.queryByText("secret")).toBeNull();
});

test("an empty rejection message still exposes error and retry, then recovers", async () => {
  const source = vi
    .fn()
    .mockRejectedValueOnce(new Error(""))
    .mockResolvedValueOnce({ rows: [row("retry")], total: 1 });
  render(<AutoTable<Row> {...props} dataSource={source} />);
  await act(async () => {});
  check("error");
  await act(async () => screen.getByTestId("rac-retry").click());
  check("ready", "retry");
});

test("returning to remote after local does not resurrect an older remote dataset", async () => {
  const { source, calls } = requests();
  const remote = <AutoTable<Row> {...props} dataSource={source} />;
  const view = render(remote);
  await act(async () => {});
  await act(async () => calls[0].finish(false));
  check("ready", "row-0");
  view.rerender(<AutoTable<Row> {...props} data={[row("local")]} />);
  check("ready", "local");
  await act(async () => view.rerender(remote));
  check("loading");
  await act(async () => calls[1].finish(false));
  check("ready", "row-1");
});

test("returning to the same remote source and refreshing each require a new result", async () => {
  const { source, calls } = requests();
  const other: DataSource<Row> = (q, c) => source(q, c);
  const remote = <AutoTable<Row> {...props} dataSource={source} />;
  const view = render(remote);
  await act(async () => {});
  await act(async () => calls[0].finish(false));
  check("ready", "row-0");
  await act(async () =>
    view.rerender(<AutoTable<Row> {...props} dataSource={other} />),
  );
  await act(async () => view.rerender(remote));
  check("loading", "row-0");
  await act(async () => calls[1].finish(true));
  check("loading", "row-0");
  await act(async () => calls[2].finish(false));
  check("ready", "row-2");
  await act(async () =>
    screen.getByRole("button", { name: "Refresh" }).click(),
  );
  check("loading", "row-2");
  await act(async () => calls[3].finish(false));
  check("ready", "row-3");
});
