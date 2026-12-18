import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import {
  AutoSelect,
  type AutoSelectLoadParams,
  type AutoSelectLoadResult,
} from "../src";

const apple = { label: "Apple", value: "apple" };

function scrollToBottom(listbox: HTMLElement) {
  Object.defineProperties(listbox, {
    scrollHeight: { configurable: true, value: 500 },
    clientHeight: { configurable: true, value: 200 },
    scrollTop: { configurable: true, value: 300 },
  });
  fireEvent.scroll(listbox);
}

test("controlled single selection remains cleared when its value becomes undefined", async () => {
  const user = userEvent.setup();
  function ControlledSelect() {
    const [value, setValue] = useState<string | undefined>();
    return (
      <form>
        <AutoSelect
          name="fruit"
          value={value}
          onChange={setValue}
          options={[apple]}
          placeholder="Choose"
          virtual={false}
        />
      </form>
    );
  }

  const { container } = render(<ControlledSelect />);
  await user.click(screen.getByRole("combobox"));
  await user.click(screen.getByRole("option", { name: "Apple" }));
  await user.click(screen.getByRole("button", { name: "Clear" }));

  expect(screen.getByRole("combobox")).toHaveTextContent("Choose");
  expect(new FormData(container.querySelector("form")!).get("fruit")).toBe("");
});

test("controlled multiple selection stays empty when its value becomes undefined", async () => {
  const user = userEvent.setup();
  function ControlledSelect() {
    const [value, setValue] = useState<string[] | undefined>();
    return (
      <AutoSelect
        multiple
        value={value}
        onChange={(next) => setValue(next.length ? next : undefined)}
        options={[apple]}
        placeholder="Choose"
        virtual={false}
      />
    );
  }

  render(<ControlledSelect />);
  await user.click(screen.getByRole("combobox"));
  await user.click(screen.getByRole("option", { name: "Apple" }));
  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(screen.getByRole("combobox")).toHaveTextContent("Choose");
});

test("search retains focus and accepts further input after all options are filtered out", async () => {
  const user = userEvent.setup();
  render(<AutoSelect options={[apple]} virtual={false} />);
  await user.click(screen.getByRole("combobox"));
  const search = screen.getByRole("textbox", { name: "Search options" });
  await waitFor(() => expect(search).toHaveFocus());

  await user.type(search, "berry");
  expect(search).toHaveValue("berry");
  expect(search).toHaveFocus();
  await user.clear(search);
  expect(screen.getByRole("option", { name: "Apple" })).toBeVisible();
});

test("the trigger and focused search input identify the listbox and active option", async () => {
  const user = userEvent.setup();
  render(<AutoSelect options={[apple]} virtual={false} />);
  const trigger = screen.getByRole("combobox");
  await user.click(trigger);
  const search = screen.getByRole("textbox", { name: "Search options" });
  const listbox = screen.getByRole("listbox");
  expect(trigger).toHaveAttribute("aria-controls", listbox.id);
  expect(search).toHaveAttribute("aria-controls", listbox.id);
  fireEvent.keyDown(search, { key: "ArrowDown" });
  expect(search).toHaveAttribute(
    "aria-activedescendant",
    screen.getByRole("option", { name: "Apple" }).id,
  );
});

test("disabling an open select closes it and prevents further selection", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const { rerender } = render(
    <AutoSelect options={[apple]} onChange={onChange} virtual={false} />,
  );
  await user.click(screen.getByRole("combobox"));
  rerender(
    <AutoSelect
      disabled
      options={[apple]}
      onChange={onChange}
      virtual={false}
    />,
  );

  expect(screen.getByRole("combobox")).toBeDisabled();
  expect(
    screen.queryByRole("option", { name: "Apple" }),
  ).not.toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
});

test("disabled single and multiple selects are omitted from native form submission", () => {
  const { container } = render(
    <form>
      <AutoSelect disabled name="single" value="apple" options={[apple]} />
      <AutoSelect
        disabled
        multiple
        name="multiple"
        value={["apple"]}
        options={[apple]}
      />
    </form>,
  );
  const data = new FormData(container.querySelector("form")!);
  expect(data.has("single")).toBe(false);
  expect(data.has("multiple")).toBe(false);
});

test("retrying a failed later page requests that page again without scrolling", async () => {
  const user = userEvent.setup();
  const pages: number[] = [];
  let failed = false;
  const loadOptions = async ({ page }: AutoSelectLoadParams) => {
    pages.push(page);
    if (page === 1 && !failed) {
      failed = true;
      throw new Error("Connection failed");
    }
    return {
      options: [{ label: `Page ${page}`, value: String(page) }],
      hasMore: page === 0,
    };
  };

  render(<AutoSelect loadOptions={loadOptions} virtual={false} />);
  await user.click(screen.getByRole("combobox"));
  await screen.findByRole("option", { name: "Page 0" });
  scrollToBottom(screen.getByRole("listbox"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Connection failed",
  );
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("option", { name: "Page 1" })).toBeVisible();
  expect(pages).toEqual([0, 1, 1]);
});

test("Enter activates the retry button instead of selecting the active option", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  let pageOneAttempts = 0;
  const loadOptions = async ({ page }: AutoSelectLoadParams) => {
    if (page === 1 && ++pageOneAttempts === 1)
      throw new Error("Connection failed");
    return {
      options: [{ label: `Page ${page}`, value: String(page) }],
      hasMore: page === 0,
    };
  };

  render(
    <AutoSelect
      loadOptions={loadOptions}
      onChange={onChange}
      virtual={false}
    />,
  );
  await user.click(screen.getByRole("combobox"));
  await screen.findByRole("option", { name: "Page 0" });
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Search options" }), {
    key: "ArrowDown",
  });
  scrollToBottom(screen.getByRole("listbox"));
  await screen.findByRole("alert");
  screen.getByRole("button", { name: "Retry" }).focus();
  await user.keyboard("{Enter}");

  expect(await screen.findByRole("option", { name: "Page 1" })).toBeVisible();
  expect(onChange).not.toHaveBeenCalled();
});

test("many preselected values do not require quadratic option lookups", () => {
  const count = 2000;
  let valueReads = 0;
  const options = Array.from({ length: count }, (_, value) => ({
    label: `Item ${value}`,
    get value() {
      valueReads++;
      return value;
    },
  }));

  render(
    <AutoSelect
      multiple
      value={options.map((_, value) => value)}
      options={options}
      maxTagCount={2}
    />,
  );

  expect(valueReads).toBeLessThan(count * 30);
  expect(screen.getByRole("combobox")).toHaveTextContent("+1998");
});

test("an initial error remains retryable after a search is typed and cleared before debounce", async () => {
  const user = userEvent.setup();
  let attempts = 0;
  const loadOptions = async () => {
    attempts++;
    if (attempts === 1) throw new Error("Connection failed");
    return { options: [apple], hasMore: false };
  };

  render(
    <AutoSelect
      loadOptions={loadOptions}
      searchDebounceMs={1000}
      virtual={false}
    />,
  );
  await user.click(screen.getByRole("combobox"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Connection failed",
  );
  const search = screen.getByRole("textbox", { name: "Search options" });
  fireEvent.change(search, { target: { value: "b" } });
  fireEvent.change(search, { target: { value: "" } });

  expect(screen.getByRole("alert")).toHaveTextContent("Connection failed");
  await user.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("option", { name: "Apple" })).toBeVisible();
  expect(attempts).toBe(2);
});

test("total-based pagination stops after consuming duplicate server rows", async () => {
  const user = userEvent.setup();
  const pages: number[] = [];
  const loadOptions = async ({ page }: AutoSelectLoadParams) => {
    pages.push(page);
    return { options: page < 2 ? [apple] : [], total: 2 };
  };

  render(<AutoSelect loadOptions={loadOptions} pageSize={1} virtual={false} />);
  await user.click(screen.getByRole("combobox"));
  await screen.findByRole("option", { name: "Apple" });
  const listbox = screen.getByRole("listbox");
  await act(async () => {
    scrollToBottom(listbox);
  });
  expect(pages).toEqual([0, 1]);
  await act(async () => {
    scrollToBottom(listbox);
  });
  expect(pages).toEqual([0, 1]);
});

test("virtual pagination stops automatically after a duplicated final page", async () => {
  const height = vi
    .spyOn(HTMLElement.prototype, "offsetHeight", "get")
    .mockReturnValue(260);
  const width = vi
    .spyOn(HTMLElement.prototype, "offsetWidth", "get")
    .mockReturnValue(300);
  const user = userEvent.setup();
  const pages: number[] = [];
  const loadOptions = async ({ page }: AutoSelectLoadParams) => {
    pages.push(page);
    return {
      options: page < 2 ? [apple] : [],
      total: 2,
      ...(page >= 4 ? { hasMore: false } : {}),
    };
  };

  try {
    render(<AutoSelect loadOptions={loadOptions} pageSize={1} />);
    await user.click(screen.getByRole("combobox"));
    await waitFor(() => expect(pages).toContain(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(pages).toEqual([0, 1]);
  } finally {
    height.mockRestore();
    width.mockRestore();
  }
});

test("stale remote options cannot be selected while a new search is pending", async () => {
  const user = userEvent.setup();
  let resolveSearch!: (result: AutoSelectLoadResult<string>) => void;
  const pending = new Promise<AutoSelectLoadResult<string>>((resolve) => {
    resolveSearch = resolve;
  });
  const onChange = vi.fn();
  const loadOptions = vi.fn(({ search }: AutoSelectLoadParams) =>
    search ? pending : Promise.resolve({ options: [apple], hasMore: false }),
  );

  render(
    <AutoSelect
      loadOptions={loadOptions}
      onChange={onChange}
      searchDebounceMs={0}
      virtual={false}
    />,
  );
  await user.click(screen.getByRole("combobox"));
  await screen.findByRole("option", { name: "Apple" });
  fireEvent.change(screen.getByRole("textbox", { name: "Search options" }), {
    target: { value: "berry" },
  });
  await waitFor(() =>
    expect(loadOptions).toHaveBeenCalledWith(
      expect.objectContaining({ search: "berry" }),
    ),
  );
  expect(
    screen.queryByRole("option", { name: "Apple" }),
  ).not.toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();

  await act(async () => {
    resolveSearch({
      options: [{ label: "Berry", value: "berry" }],
      hasMore: false,
    });
  });
  expect(await screen.findByRole("option", { name: "Berry" })).toBeVisible();
});

test("a late response from an earlier search cannot replace newer results", async () => {
  const user = userEvent.setup();
  let resolveFirst!: (result: AutoSelectLoadResult<string>) => void;
  const firstSearch = new Promise<AutoSelectLoadResult<string>>((resolve) => {
    resolveFirst = resolve;
  });
  const loadOptions = vi.fn(({ search }: AutoSelectLoadParams) => {
    if (search === "berry") return firstSearch;
    return Promise.resolve({
      options: search ? [{ label: "Cherry", value: "cherry" }] : [apple],
      hasMore: false,
    });
  });

  render(
    <AutoSelect
      loadOptions={loadOptions}
      searchDebounceMs={0}
      virtual={false}
    />,
  );
  await user.click(screen.getByRole("combobox"));
  await screen.findByRole("option", { name: "Apple" });
  const search = screen.getByRole("textbox", { name: "Search options" });
  fireEvent.change(search, { target: { value: "berry" } });
  await waitFor(() =>
    expect(loadOptions).toHaveBeenCalledWith(
      expect.objectContaining({ search: "berry" }),
    ),
  );
  fireEvent.change(search, { target: { value: "cherry" } });
  expect(await screen.findByRole("option", { name: "Cherry" })).toBeVisible();

  await act(async () => {
    resolveFirst({
      options: [{ label: "Berry", value: "berry" }],
      hasMore: false,
    });
  });
  expect(screen.getByRole("option", { name: "Cherry" })).toBeVisible();
  expect(
    screen.queryByRole("option", { name: "Berry" }),
  ).not.toBeInTheDocument();
});

test.each(["default", "custom"] as const)(
  "%s local filtering preserves server-provided search results",
  async (mode) => {
    const user = userEvent.setup();
    const loadOptions = async ({ search }: AutoSelectLoadParams) => ({
      options: search ? [{ label: "Server synonym", value: "remote" }] : [],
      hasMore: false,
    });

    render(
      <AutoSelect
        options={[
          apple,
          { label: "Local berry", value: "berry", description: "alias" },
        ]}
        loadOptions={loadOptions}
        filterOption={
          mode === "custom"
            ? (option, search) => option.description === search
            : undefined
        }
        searchDebounceMs={0}
        virtual={false}
      />,
    );
    await user.click(screen.getByRole("combobox"));
    fireEvent.change(screen.getByRole("textbox", { name: "Search options" }), {
      target: { value: mode === "custom" ? "alias" : "berry" },
    });

    expect(
      await screen.findByRole("option", { name: "Server synonym" }),
    ).toBeVisible();
    expect(screen.getByRole("option", { name: "Local berry" })).toBeVisible();
    expect(
      screen.queryByRole("option", { name: "Apple" }),
    ).not.toBeInTheDocument();
  },
);

test("externally selected remote labels survive a later search", async () => {
  const user = userEvent.setup();
  const loadOptions = async ({ search }: AutoSelectLoadParams) => ({
    options: search ? [{ label: "Berry", value: "berry" }] : [apple],
    hasMore: false,
  });

  render(
    <AutoSelect
      value="apple"
      loadOptions={loadOptions}
      searchDebounceMs={0}
      virtual={false}
    />,
  );
  await user.click(screen.getByRole("combobox"));
  await screen.findByRole("option", { name: "Apple" });
  expect(screen.getByRole("combobox")).toHaveTextContent("Apple");
  fireEvent.change(screen.getByRole("textbox", { name: "Search options" }), {
    target: { value: "berry" },
  });
  await screen.findByRole("option", { name: "Berry" });
  expect(screen.getByRole("combobox")).toHaveTextContent("Apple");
});

test("dropdown options expose title and virtualized listbox expands for overflowing labels", async () => {
  const user = userEvent.setup();
  const scrollWidthSpy = vi
    .spyOn(HTMLElement.prototype, "scrollWidth", "get")
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("auto-select-option-label") ? 280 : 0;
    });
  const clientWidthSpy = vi
    .spyOn(HTMLElement.prototype, "clientWidth", "get")
    .mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("auto-select-option-label")) return 100;
      if (this.classList.contains("auto-select-listbox")) return 140;
      return 0;
    });
  const clientHeightSpy = vi
    .spyOn(HTMLElement.prototype, "clientHeight", "get")
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("auto-select-listbox") ? 260 : 0;
    });
  const offsetHeightSpy = vi
    .spyOn(HTMLElement.prototype, "offsetHeight", "get")
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("auto-select-listbox") ? 260 : 0;
    });
  try {
    render(
      <AutoSelect
        options={[
          {
            label: "A very long option label that exceeds a narrow trigger",
            value: "long",
          },
        ]}
      />,
    );
    await user.click(screen.getByRole("combobox"));
    const option = await screen.findByRole("option", {
      name: "A very long option label that exceeds a narrow trigger",
    });
    expect(option).toHaveAttribute(
      "title",
      "A very long option label that exceeds a narrow trigger",
    );
    const listbox = screen.getByRole("listbox");
    expect(listbox.style.width).toBe("320px");
    expect(listbox.style.overflowX).toBe("hidden");
    expect(listbox.style.overflowY).toBe("auto");
  } finally {
    scrollWidthSpy.mockRestore();
    clientWidthSpy.mockRestore();
    clientHeightSpy.mockRestore();
    offsetHeightSpy.mockRestore();
  }
});
