import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import {
  AutoForm,
  AutoConfigProvider,
  type AutoFormHandle,
  type AutoSelectLoadParams,
  type AutoSelectLoadResult,
  type Field,
} from "../src";
import { resetDevChecks } from "../src/core/dev";

afterEach(() => vi.restoreAllMocks());

test.each([
  ["select", false],
  ["auto-select", true],
  ["virtual-select", true],
  ["select-v2", true],
] as const)("%s renders, and only an alias warns that it is deprecated", (type, deprecated) => {
  resetDevChecks();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  render(
    <AutoForm<{ choice: number }>
      fields={[
        {
          name: "choice",
          label: "Choice",
          type: type as "virtual-select",
          options: [{ value: 1, label: "One" }],
        },
      ]}
      defaultValue={{ choice: 1 }}
    />,
  );
  expect(screen.getByRole("combobox", { name: "Choice" })).toHaveTextContent("One");
  expect(warn.mock.calls.flat().join("\n").includes("RAC-FIELD-DEPRECATED")).toBe(deprecated);
});

type ChoiceModel = { choice: number | boolean | undefined };
const choices = [
  { value: 0, label: "Zero", group: "Numbers" },
  { value: false, label: "No", group: "Flags" },
];

test.each([
  ["select", { type: "select" as const }],
  ["auto-select", { type: "auto-select" as const }],
  ["virtual-select", { type: "virtual-select" as const }],
  ["select-v2", { type: "select-v2" as const }],
  ["select with virtual", { type: "select" as const, virtual: true }],
])(
  "%s preserves falsy values through selection, submission, and reset",
  async (_, config) => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    const user = userEvent.setup();
    const submit = vi.fn();
    const ref = createRef<AutoFormHandle<ChoiceModel>>();
    const field: Field<ChoiceModel> = {
      ...config,
      name: "choice",
      label: "Choice",
      options: choices,
    };

    render(
      <AutoForm
        ref={ref}
        fields={[field]}
        defaultValue={{ choice: 0 }}
        onSubmit={submit}
      />,
    );
    const trigger = screen.getByRole("combobox", { name: "Choice" });
    expect(trigger).toHaveTextContent("Zero");
    await user.click(trigger);
    expect(screen.getByText("Flags")).toBeVisible();
    await user.click(await screen.findByRole("option", { name: "No" }));
    expect(ref.current?.getValues()).toEqual({ choice: false });

    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ choice: false }));
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(trigger).toHaveTextContent("Zero");
    expect(ref.current?.getValues()).toEqual({ choice: 0 });
  },
);

test("required auto-select reports help and validation on both trigger and search", async () => {
  const user = userEvent.setup();
  const submit = vi.fn();
  render(
    <AutoForm<ChoiceModel>
      fields={[
        {
          name: "choice",
          label: "Choice",
          type: "auto-select",
          options: choices,
          virtual: false,
          required: true,
          tip: "Choose a value",
        },
      ]}
      onSubmit={submit}
    />,
  );

  const trigger = screen.getByRole("combobox", { name: "Choice" });
  expect(trigger).toHaveAccessibleDescription("Choose a value");
  await user.click(screen.getByRole("button", { name: "Submit" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Choice is required",
  );
  expect(trigger).toHaveAttribute("aria-invalid", "true");
  expect(trigger).toHaveAccessibleDescription(
    "Choose a value Choice is required",
  );

  await user.click(trigger);
  const search = screen.getByRole("textbox", { name: "Search options" });
  expect(search).toHaveAttribute("aria-invalid", "true");
  expect(search).toHaveAccessibleDescription(
    "Choose a value Choice is required",
  );
  await user.click(screen.getByRole("option", { name: "No" }));
  expect(trigger).toHaveAttribute("aria-invalid", "false");
  expect(trigger).toHaveAccessibleDescription("Choose a value");
  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith({ choice: false }));
});

test("a controlled form can reject both selection and clearing", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const value = { choice: "a" };
  const fields: Field<typeof value>[] = [
    {
      name: "choice",
      label: "Choice",
      type: "auto-select",
      virtual: false,
      options: [
        { value: "a", label: "Alpha" },
        { value: "b", label: "Beta" },
      ],
    },
  ];

  render(<AutoForm fields={fields} value={value} onChange={onChange} />);
  const trigger = screen.getByRole("combobox", { name: "Choice" });
  await user.click(trigger);
  await user.click(screen.getByRole("option", { name: "Beta" }));
  expect(onChange).toHaveBeenLastCalledWith({ choice: "b" });
  await waitFor(() => expect(trigger).toHaveTextContent("Alpha"));

  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(onChange).toHaveBeenLastCalledWith({ choice: undefined });
  await waitFor(() => expect(trigger).toHaveTextContent("Alpha"));
});

test("dynamic options, selected labels, and disabled state follow other form fields", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  type Model = { team: string; member: string; locked: boolean };
  const user = userEvent.setup();
  const ref = createRef<AutoFormHandle<Model>>();
  const fields: Field<Model>[] = [
    {
      name: "team",
      label: "Team",
      type: "select",
      options: [
        { value: "west", label: "West" },
        { value: "east", label: "East" },
      ],
    },
    {
      name: "member",
      label: "Member",
      type: "auto-select",
      virtual: false,
      options: (values) =>
        values.team === "west"
          ? [{ value: "u1", label: "Alice" }]
          : [{ value: "u2", label: "Bob" }],
      selectedOptions: (values) =>
        values.team === "east" ? [{ value: "u1", label: "Former Alice" }] : [],
      disabled: (values) => values.locked,
    },
    { name: "locked", label: "Locked", type: "switch" },
  ];

  render(
    <AutoForm
      ref={ref}
      fields={fields}
      defaultValue={{ team: "west", member: "u1", locked: false }}
    />,
  );
  const member = screen.getByRole("combobox", { name: "Member" });
  expect(member).toHaveTextContent("Alice");
  await user.click(screen.getByRole("combobox", { name: "Team" }));
  await user.click(screen.getByRole("option", { name: "East" }));
  expect(member).toHaveTextContent("Former Alice");
  await user.click(member);
  await user.click(screen.getByRole("option", { name: "Bob" }));
  expect(ref.current?.getValues()).toEqual({
    team: "east",
    member: "u2",
    locked: false,
  });
  await user.click(screen.getByRole("switch", { name: "Locked" }));
  expect(member).toBeDisabled();
});

test("remote search forwards loader options, aborts stale requests, and updates form values", async () => {
  const user = userEvent.setup();
  const ref = createRef<AutoFormHandle<{ owner: string }>>();
  const calls: AutoSelectLoadParams[] = [];
  const pending = new Map<
    string,
    (result: AutoSelectLoadResult<string>) => void
  >();
  const loadOptions = (params: AutoSelectLoadParams) => {
    calls.push(params);
    if (!params.search)
      return Promise.resolve({
        options: [{ value: "initial", label: "Initial" }],
        hasMore: false,
      });
    return new Promise<AutoSelectLoadResult<string>>((resolve) =>
      pending.set(params.search, resolve),
    );
  };

  render(
    <AutoForm
      ref={ref}
      fields={[
        {
          name: "owner",
          label: "Owner",
          type: "auto-select",
          loadOptions,
          pageSize: 2,
          searchDebounceMs: 0,
          virtual: false,
        },
      ]}
    />,
  );
  await user.click(screen.getByRole("combobox", { name: "Owner" }));
  await screen.findByRole("option", { name: "Initial" });
  expect(calls[0]).toMatchObject({
    search: "",
    page: 0,
    pageSize: 2,
    offset: 0,
  });

  const search = screen.getByRole("textbox", { name: "Search options" });
  fireEvent.change(search, { target: { value: "old" } });
  await waitFor(() => expect(pending.has("old")).toBe(true));
  fireEvent.change(search, { target: { value: "new" } });
  await waitFor(() => expect(pending.has("new")).toBe(true));
  expect(calls.find((call) => call.search === "old")?.signal.aborted).toBe(
    true,
  );
  await act(async () =>
    pending.get("new")!({
      options: [{ value: "u2", label: "New result" }],
      hasMore: false,
    }),
  );
  await act(async () =>
    pending.get("old")!({
      options: [{ value: "u1", label: "Old result" }],
      hasMore: false,
    }),
  );
  expect(
    screen.queryByRole("option", { name: "Old result" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("option", { name: "New result" }));
  expect(ref.current?.getValues()).toEqual({ owner: "u2" });
});

test("read-only multiple values resolve local, selected, and fallback labels", () => {
  render(
    <AutoForm<{ choices: Array<number | boolean> }>
      readOnly
      value={{ choices: [0, false, 9] }}
      fields={[
        {
          name: "choices",
          label: "Choices",
          type: "auto-select",
          multiple: true,
          options: [{ value: 0, label: "Zero" }],
          selectedOptions: [{ value: false, label: "No" }],
          resolveLabel: (value) => `Unknown ${String(value)}`,
        },
      ]}
    />,
  );
  expect(screen.getByText("Zero, No, Unknown 9")).toBeVisible();
  expect(
    screen.queryByRole("combobox", { name: "Choices" }),
  ).not.toBeInTheDocument();
});

test(
  "the form input class and style reach the auto-select trigger",
  () => {
    render(
      <AutoForm<{ choice: string }>
        classNames={{ input: "form-input" }}
        fields={[
          {
            name: "choice",
            label: "Choice",
            type: "auto-select",
            options: [{ value: "a", label: "Alpha" }],
            classNames: { input: "choice-input" },
            styles: { input: { backgroundColor: "rgb(1, 2, 3)" } },
          },
        ]}
      />,
    );
    const trigger = screen.getByRole("combobox", { name: "Choice" });
    expect(trigger).toHaveClass("form-input", "choice-input");
    expect(trigger).toHaveStyle({ backgroundColor: "rgb(1, 2, 3)" });
  },
);

test(
  "local form size and density override global settings for auto-select",
  () => {
    render(
      <AutoConfigProvider config={{ size: "large", density: "comfortable" }}>
        <AutoForm<{ choice: string }>
          size="small"
          density="compact"
          fields={[
            {
              name: "choice",
              label: "Choice",
              type: "auto-select",
              options: [{ value: "a", label: "Alpha" }],
            },
          ]}
        />
      </AutoConfigProvider>,
    );
    const root = screen
      .getByRole("combobox", { name: "Choice" })
      .closest(".auto-select");
    expect(root).toHaveAttribute("data-size", "small");
    expect(root).toHaveAttribute("data-density", "compact");
  },
);

test(
  "read-only multi-select resolves large option lists without quadratic scans",
  () => {
    const count = 1500;
    let valueReads = 0;
    const options = Array.from({ length: count }, (_, value) => ({
      label: `Item ${value}`,
      get value() {
        valueReads++;
        return value;
      },
    }));
    render(
      <AutoForm<{ choices: number[] }>
        readOnly
        value={{ choices: options.map((_, value) => value) }}
        fields={[
          {
            name: "choices",
            label: "Choices",
            type: "auto-select",
            multiple: true,
            options,
          },
        ]}
      />,
    );

    expect(screen.getByText(/^Item 0, Item 1,/)).toBeVisible();
    expect(valueReads).toBeLessThan(count * 20);
  },
);

test("legacy virtual select fields with loadOptions do not emit missing-options warnings", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  render(
    <AutoForm<{ a: string; b: string }>
      fields={[
        {
          name: "a",
          label: "Virtual",
          type: "virtual-select",
          options: [],
          loadOptions: async () => ({ options: [] }),
        },
        {
          name: "b",
          label: "Select Virtual",
          type: "select",
          virtual: true,
          options: [],
          loadOptions: async () => ({ options: [] }),
        },
      ]}
    />,
  );

  expect(warn.mock.calls.flat().join("\n")).not.toContain("RAC-FIELD-OPTIONS");
});
