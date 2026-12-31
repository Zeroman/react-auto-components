import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AutoTable, AutoConfigProvider, createAutoAccess } from "../src";

const props = {
  id: "people",
  columns: [{ key: "name", label: "Name" }],
  rowKey: "id",
  virtual: false,
  persistence: false,
} as const;
const page = (name: string) => ({ rows: [{ id: "1", name }], total: 1 });
const sourceA = async () => page("Alice");
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test.each(["Edit row 1", "Delete row 1", "Add"])(
  "switching source closes %s and protects retained rows",
  async (label) => {
    const u = userEvent.setup();
    const next = deferred<ReturnType<typeof page>>();
    const sourceB = () => next.promise;
    const handlers = { onEdit: vi.fn(), onDelete: vi.fn(), onAdd: vi.fn() };
    const view = render(
      <AutoTable {...props} dataSource={sourceA} {...handlers} />,
    );
    await screen.findByText("Alice");
    await u.click(screen.getByRole("button", { name: label }));
    expect(screen.getByTestId("rac-dialog")).toBeVisible();
    view.rerender(<AutoTable {...props} dataSource={sourceB} {...handlers} />);
    expect(screen.queryByTestId("rac-dialog")).toBeNull();
    expect(screen.getByText("Alice")).toBeVisible();
    expect(screen.getByLabelText("Edit row 1")).toBeDisabled();
    expect(screen.getByLabelText("Delete row 1")).toBeDisabled();
    expect(screen.getByLabelText("Select row 1")).toBeDisabled();
    expect(screen.getByLabelText("Select current page")).toBeDisabled();
    await act(async () => next.resolve(page("Bob")));
    await u.click(screen.getByLabelText("Edit row 1"));
    expect(screen.getByLabelText("Name")).toHaveValue("Bob");
  },
);

test("revoking a CRUD handler discards the dialog even if restored", async () => {
  const u = userEvent.setup();
  const onEdit = vi.fn();
  const view = render(
    <AutoTable {...props} data={page("Alice").rows} onEdit={onEdit} />,
  );
  await u.click(screen.getByLabelText("Edit row 1"));
  view.rerender(<AutoTable {...props} data={page("Alice").rows} />);
  view.rerender(
    <AutoTable {...props} data={page("Alice").rows} onEdit={onEdit} />,
  );
  expect(screen.queryByTestId("rac-dialog")).toBeNull();
});

test("a late delete cannot clear same-ID selection or refresh a successor source", async () => {
  const u = userEvent.setup();
  const pending = deferred<void>();
  const onDelete = vi.fn(() => pending.promise);
  const sourceB = vi.fn(async () => page("Bob"));
  const view = render(
    <AutoTable {...props} dataSource={sourceA} onDelete={onDelete} />,
  );
  await u.click(await screen.findByLabelText("Delete row 1"));
  await u.click(screen.getByTestId("rac-ok"));
  expect(onDelete).toHaveBeenCalledTimes(1);
  view.rerender(
    <AutoTable {...props} dataSource={sourceB} onDelete={onDelete} />,
  );
  await screen.findByText("Bob");
  await u.click(screen.getByLabelText("Select row 1"));
  await act(async () => pending.resolve());
  expect(screen.getByLabelText("Select row 1")).toBeChecked();
  expect(sourceB).toHaveBeenCalledTimes(1);
});

test("a permission change during validation stops a stale edit before dispatch", async () => {
  const u = userEvent.setup();
  const access = createAutoAccess({ permissions: ["write"] });
  const validation = deferred<undefined>();
  const rule = vi.fn(() => validation.promise);
  const onEdit = vi.fn();
  render(
    <AutoConfigProvider config={{ access }}>
      <AutoTable
        {...props}
        data={page("Alice").rows}
        onEdit={onEdit}
        formFields={[
          {
            name: "name",
            label: "Name",
            permissions: ["write"],
            rules: [rule],
          },
        ]}
      />
    </AutoConfigProvider>,
  );
  await u.click(screen.getByLabelText("Edit row 1"));
  await u.click(screen.getByTestId("rac-ok"));
  await waitFor(() => expect(rule).toHaveBeenCalled());
  act(() => access.setState({ permissions: [] }));
  await act(async () => validation.resolve(undefined));
  expect(onEdit).not.toHaveBeenCalled();
  expect(screen.queryByTestId("rac-dialog")).toBeNull();
});

test("unmount during validation never dispatches the old edit", async () => {
  const u = userEvent.setup();
  const validation = deferred<undefined>();
  const rule = vi.fn(() => validation.promise);
  const onEdit = vi.fn();
  const view = render(
    <AutoTable
      {...props}
      data={page("Alice").rows}
      onEdit={onEdit}
      formFields={[{ name: "name", rules: [rule] }]}
    />,
  );
  await u.click(screen.getByLabelText("Edit row 1"));
  await u.click(screen.getByTestId("rac-ok"));
  await waitFor(() => expect(rule).toHaveBeenCalled());
  view.unmount();
  await act(async () => validation.resolve(undefined));
  expect(onEdit).not.toHaveBeenCalled();
});

test("a failed replacement keeps old records read-only until retry succeeds", async () => {
  const u = userEvent.setup();
  const sourceB = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(page("Bob"));
  const onEdit = vi.fn();
  const view = render(
    <AutoTable {...props} dataSource={sourceA} onEdit={onEdit} />,
  );
  await screen.findByText("Alice");
  view.rerender(<AutoTable {...props} dataSource={sourceB} onEdit={onEdit} />);
  await screen.findByText("offline");
  expect(screen.getByText("Alice")).toBeVisible();
  expect(screen.getByLabelText("Edit row 1")).toBeDisabled();
  await u.click(screen.getByTestId("rac-retry"));
  await screen.findByText("Bob");
  expect(screen.getByLabelText("Edit row 1")).toBeEnabled();
});

test("an unmounted delete must not emit a late selection callback", async () => {
  const u = userEvent.setup();
  const pending = deferred<void>();
  const onDelete = vi.fn(() => pending.promise);
  const onSelectionChange = vi.fn();
  const view = render(
    <AutoTable
      {...props}
      data={page("Alice").rows}
      onDelete={onDelete}
      onSelectionChange={onSelectionChange}
    />,
  );
  await u.click(screen.getByLabelText("Select row 1"));
  await u.click(screen.getByTestId("rac-delete-selected"));
  await u.click(screen.getByTestId("rac-ok"));
  expect(onDelete).toHaveBeenCalledTimes(1);
  view.unmount();
  onSelectionChange.mockClear();
  await act(async () => pending.resolve());
  expect(onSelectionChange).not.toHaveBeenCalled();
});

test("same registered loader retains edits across rerenders, replacing it closes the editor", async () => {
  const u = userEvent.setup();
  const host = (loader: typeof sourceA) => (
    <AutoConfigProvider config={{ sources: { people: loader } }}>
      <AutoTable<{ id: string; name: string }>
        {...props}
        source="people"
        formFields={[{ name: "name", label: "Name" }]}
        onEdit={() => undefined}
      />
    </AutoConfigProvider>
  );
  const view = render(host(sourceA));
  await u.click(await screen.findByLabelText("Edit row 1"));
  await u.type(screen.getByLabelText("Name"), " draft");
  view.rerender(host(sourceA));
  expect(screen.getByLabelText("Name")).toHaveValue("Alice draft");
  view.rerender(host(async () => page("Bob")));
  expect(screen.queryByTestId("rac-dialog")).toBeNull();
  await screen.findByText("Bob");
  await u.click(screen.getByLabelText("Edit row 1"));
  expect(screen.getByLabelText("Name")).toHaveValue("Bob");
});
