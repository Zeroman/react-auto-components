import { test, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { AutoForm, type AutoFormHandle } from "../src/components/AutoForm";
import type { Field } from "../src/core/types";
afterEach(() => vi.restoreAllMocks());
test("dependent visibility and readonly fields", async () => {
  const u = userEvent.setup();
  render(
    <AutoForm
      fields={[
        {
          name: "enabled",
          type: "switch",
          label: "Enabled",
          defaultValue: false,
        },
        { name: "details", label: "Details", hidden: (v) => !v.enabled },
      ]}
    />,
  );
  expect(screen.queryByLabelText("Details")).not.toBeInTheDocument();
  await u.click(screen.getByRole("switch"));
  expect(screen.getByLabelText("Details")).toBeVisible();
});
test("cascader keeps path and checkbox preserves false", async () => {
  const u = userEvent.setup(),
    submit = vi.fn();
  render(
    <AutoForm
      fields={[
        {
          name: "path",
          label: "Path",
          type: "cascader",
          options: [
            {
              label: "Root",
              value: 0,
              children: [{ label: "Leaf", value: false }],
            },
          ],
        },
        {
          name: "flags",
          label: "Flag",
          type: "checkbox",
          options: [{ value: false, label: "No" }],
        },
      ]}
      onSubmit={submit}
    />,
  );
  await u.selectOptions(screen.getByLabelText("Cascader level 1"), "0");
  await u.selectOptions(screen.getByLabelText("Cascader level 2"), "0");
  await u.click(screen.getByLabelText("No"));
  await u.click(screen.getByText("Submit"));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({ path: [0, false], flags: [false] }),
  );
});
test("float intermediate values are editable", async () => {
  const u = userEvent.setup();
  render(
    <AutoForm fields={[{ name: "amount", type: "float", label: "Amount" }]} />,
  );
  const input = screen.getByLabelText("Amount");
  await u.type(input, "-1.2.3x");
  expect(input).toHaveValue("-1.23");
});
test("date range timestamp round trip uses local calendar dates", async () => {
  const u = userEvent.setup(),
    submit = vi.fn();
  const start = new Date(2026, 8, 1).getTime(),
    end = new Date(2026, 8, 2).getTime();
  render(
    <AutoForm
      fields={[
        {
          name: "range",
          label: "Date",
          type: "daterange",
          dateValue: "timestamp",
          defaultValue: [start, end],
        },
      ]}
      onSubmit={submit}
    />,
  );
  expect(screen.getByLabelText("Date start")).toHaveValue("2026-09-01");
  await u.click(screen.getByText("Submit"));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({ range: [start, end] }),
  );
});
test("upload callback error is visible and does not submit a successful value", async () => {
  const u = userEvent.setup();
  render(
    <AutoForm
      fields={[
        {
          name: "file",
          label: "Attachment",
          type: "upload",
          upload: async () => {
            throw new Error("Upload failed");
          },
        },
      ]}
    />,
  );
  await u.upload(
    screen.getByLabelText("Attachment"),
    new File(["a"], "a.txt", { type: "text/plain" }),
  );
  expect(await screen.findByText("Upload failed")).toBeVisible();
});
test("stale async validation cannot overwrite changed values", async () => {
  const ref = createRef<AutoFormHandle<{ name: string }>>();
  let finish!: (v: string) => void;
  render(
    <AutoForm
      ref={ref}
      defaultValue={{ name: "old" }}
      fields={[
        {
          name: "name",
          label: "Name",
          rules: [
            () =>
              new Promise<string>((r) => {
                finish = r;
              }),
          ],
        },
      ]}
    />,
  );
  let result!: Promise<boolean>;
  act(() => {
    result = ref.current!.validate();
  });
  act(() => ref.current!.setValue("name", "new"));
  await act(async () => {
    finish("Stale value");
    expect(await result).toBe(false);
  });
  expect(screen.queryByText("Stale value")).not.toBeInTheDocument();
});
test("virtual select bounds large option lists", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  const u = userEvent.setup();
  render(
    <AutoForm
      fields={[
        {
          name: "option",
          type: "select-v2",
          label: "Choose",
          options: Array.from({ length: 10000 }, (_, i) => ({
            value: i,
            label: `Option ${i}`,
          })),
        },
      ]}
    />,
  );
  await u.click(screen.getByLabelText("Choose"));
  expect(screen.getAllByRole("option").length).toBeLessThan(30);
});

test("reset aborts pending uploads and ignores late results even when reset value is unchanged", async () => {
  const u = userEvent.setup();
  let finish!: (value: string) => void, signal!: AbortSignal;
  const ref = createRef<AutoFormHandle<{ file: string }>>();
  render(
    <AutoForm
      ref={ref}
      defaultValue={{ file: "original" }}
      fields={[
        {
          name: "file",
          label: "Attachment",
          type: "upload",
          upload: (_, s) => {
            signal = s;
            return new Promise<string>((resolve) => {
              finish = resolve;
            });
          },
        },
      ]}
    />,
  );
  await u.upload(
    screen.getByLabelText("Attachment"),
    new File(["a"], "a.txt", { type: "text/plain" }),
  );
  await u.click(screen.getByText("Reset"));
  await act(async () => finish("late-upload"));
  expect(ref.current!.getValues().file).toBe("original");
  expect(signal.aborted).toBe(true);
  expect(screen.queryByText("Uploading…")).not.toBeInTheDocument();
});

test("submission waits for pending uploads", async () => {
  const u = userEvent.setup(),
    submit = vi.fn();
  let finish!: (value: string) => void;
  render(
    <AutoForm
      fields={[
        {
          name: "file",
          type: "upload",
          label: "Attachment",
          upload: () =>
            new Promise<string>((resolve) => {
              finish = resolve;
            }),
        },
      ]}
      onSubmit={submit}
    />,
  );
  await u.upload(screen.getByLabelText("Attachment"), new File(["a"], "a.txt"));
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  await act(async () => finish("uploaded"));
  await u.click(screen.getByRole("button", { name: "Submit" }));
  expect(submit).toHaveBeenCalledWith({ file: "uploaded" });
});

test("virtual select closes on outside click", async () => {
  const u = userEvent.setup();
  render(
    <div>
      <span data-testid="outside">Outside</span>
      <AutoForm
        fields={[
          {
            name: "option",
            type: "virtual-select",
            label: "Choose",
            options: [
              { value: "a", label: "Option A" },
              { value: "b", label: "Option B" },
            ],
          },
        ]}
      />
    </div>,
  );
  await u.click(screen.getByLabelText("Choose"));
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  await u.click(screen.getByTestId("outside"));
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});

test("cascader terminates gracefully on cyclic options", () => {
  type CyclicOption = {
    value: string;
    label: string;
    children?: CyclicOption[];
  };
  const nodeA: CyclicOption = { value: "a", label: "Node A" };
  const nodeB: CyclicOption = {
    value: "b",
    label: "Node B",
    children: [nodeA],
  };
  nodeA.children = [nodeB];

  render(
    <AutoForm
      fields={[
        {
          name: "cat",
          type: "cascader",
          label: "Category",
          options: [nodeA],
          defaultValue: ["a", "b", "a"],
        },
      ]}
    />,
  );
  expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
});

test("auto-select field supports grouped options, multiple selection, and async loadOptions", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  const u = userEvent.setup();
  const submit = vi.fn();
  const loadUsers = vi.fn(async ({ search }: { search: string }) => {
    const all = [
      { value: "u1", label: "Alice Chen", group: "Engineering" },
      { value: "u2", label: "Bob Lin", group: "Design" },
    ];
    return {
      options: search
        ? all.filter((o) =>
            o.label.toLowerCase().includes(search.toLowerCase()),
          )
        : all,
      hasMore: false,
    };
  });

  render(
    <AutoForm<{ owner: string; tags: string[] }>
      defaultValue={{ owner: "u1", tags: ["a"] }}
      fields={[
        {
          name: "owner",
          type: "auto-select",
          label: "Owner",
          loadOptions: loadUsers,
          searchDebounceMs: 0,
          selectedOptions: [
            { value: "u1", label: "Alice Chen", group: "Engineering" },
          ],
        },
        {
          name: "tags",
          type: "auto-select",
          label: "Tags",
          multiple: true,
          maxTagCount: 2,
          options: [
            { value: "a", label: "Alpha", group: "Core" },
            { value: "b", label: "Beta", group: "Core" },
          ],
        },
      ]}
      onSubmit={submit}
    />,
  );

  const ownerTrigger = screen.getByRole("combobox", { name: "Owner" });
  expect(ownerTrigger).toHaveTextContent("Alice Chen");
  await u.click(ownerTrigger);
  await waitFor(() => expect(loadUsers).toHaveBeenCalled());
  await u.click(await screen.findByRole("option", { name: "Bob Lin" }));

  const tagsTrigger = screen.getByRole("combobox", { name: "Tags" });
  await u.click(tagsTrigger);
  await u.click(await screen.findByRole("option", { name: "Beta" }));

  await u.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({
      owner: "u2",
      tags: ["a", "b"],
    }),
  );
});

test("auto-select field renders selectedOptions and resolveLabel in readOnly mode", () => {
  render(
    <AutoForm<{ owner: string; reviewers: string[] }>
      readOnly
      value={{ owner: "u1", reviewers: ["r1", "r2"] }}
      fields={[
        {
          name: "owner",
          type: "auto-select",
          label: "Owner",
          selectedOptions: [{ value: "u1", label: "Alice Chen" }],
        },
        {
          name: "reviewers",
          type: "auto-select",
          label: "Reviewers",
          multiple: true,
          resolveLabel: (v) => `User:${String(v)}`,
        },
      ]}
    />,
  );
  expect(screen.getByText("Alice Chen")).toBeInTheDocument();
  expect(screen.getByText("User:r1, User:r2")).toBeInTheDocument();
});

test("auto-select field supports selectType checkbox and radio in AutoForm", async () => {
  const u = userEvent.setup();
  const submit = vi.fn();
  render(
    <AutoForm<{ role: string; perms: string[]; view: string }>
      defaultValue={{ role: "viewer", perms: ["read"], view: "list" }}
      fields={[
        {
          name: "role",
          type: "auto-select",
          selectType: "radio",
          label: "Role",
          options: [
            { value: "viewer", label: "Viewer", group: "Standard" },
            { value: "admin", label: "Admin", group: "Elevated" },
          ],
        },
        {
          name: "perms",
          type: "auto-select",
          selectType: "checkbox",
          label: "Permissions",
          options: [
            { value: "read", label: "Read" },
            { value: "write", label: "Write" },
          ],
        },
        {
          name: "view",
          type: "auto-select",
          selectType: "segment",
          label: "View",
          options: [
            { value: "list", label: "List" },
            { value: "grid", label: "Grid" },
          ],
        },
      ]}
      onSubmit={submit}
    />,
  );

  await u.click(screen.getByRole("radio", { name: "Admin" }));
  await u.click(screen.getByRole("checkbox", { name: "Write" }));
  await u.click(screen.getByRole("radio", { name: "Grid" }));
  await u.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({
      role: "admin",
      perms: ["read", "write"],
      view: "grid",
    }),
  );
});
