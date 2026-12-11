import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, test, vi } from "vitest";
import {
  AutoSelect,
  type AutoSelectHandle,
  type AutoSelectLoadParams,
  type AutoSelectOption,
} from "../src";

const groupedOptions: AutoSelectOption[] = [
  { label: "Apple", value: "apple", group: "Fruits" },
  { label: "Carrot", value: "carrot", group: "Vegetables" },
  { label: "Banana", value: "banana", group: "Fruits" },
  { label: "Broccoli", value: "broccoli", group: "Vegetables", disabled: true },
  { label: "Water", value: "water" },
];

describe("AutoSelect", () => {
  test("renders grouped options and supports single selection & clear", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();

    render(
      <AutoSelect
        options={groupedOptions}
        placeholder="Pick food"
        onChange={onChange}
        virtual={false}
      />,
    );

    const trigger = screen.getByRole("combobox");
    expect(trigger).toHaveTextContent("Pick food");

    await u.click(trigger);

    const listbox = screen.getByRole("listbox");
    expect(listbox).toBeVisible();

    // Ungrouped option + grouped headers
    expect(screen.getByText("Fruits")).toBeVisible();
    expect(screen.getByText("Vegetables")).toBeVisible();
    expect(screen.getByRole("option", { name: "Water" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Apple" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Banana" })).toBeVisible();

    // Disabled option cannot be selected
    const disabledOpt = screen.getByRole("option", { name: /Broccoli/ });
    expect(disabledOpt).toBeDisabled();

    // Select Banana
    await u.click(screen.getByRole("option", { name: "Banana" }));
    expect(onChange).toHaveBeenCalledWith("banana", {
      label: "Banana",
      value: "banana",
      group: "Fruits",
    });
    expect(trigger).toHaveTextContent("Banana");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    expect(trigger).toHaveAccessibleName("Banana");

    // Clear selection
    await u.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenLastCalledWith(undefined, undefined);
    expect(trigger).toHaveTextContent("Pick food");
  });

  test("keeps combobox accessible name free of clear/remove glyphs", async () => {
    render(
      <AutoSelect
        multiple
        options={groupedOptions}
        value={["apple", "carrot"]}
        virtual={false}
      />,
    );

    const trigger = screen.getByRole("combobox");
    expect(trigger).toHaveAccessibleName("Apple, Carrot");
    expect(trigger.getAttribute("aria-label")).toBe("Apple, Carrot");
    expect(trigger.getAttribute("aria-label")).not.toMatch(/×/);
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(2);
  });

  test("supports controlled multiple selection, maxTagCount, and tag removal", async () => {
    const u = userEvent.setup();

    function ControlledMulti() {
      const [val, setVal] = useState<(string | number | boolean)[]>(["apple"]);
      return (
        <AutoSelect
          multiple
          options={groupedOptions}
          value={val}
          maxTagCount={2}
          onChange={(next) => setVal(next)}
          virtual={false}
        />
      );
    }

    render(<ControlledMulti />);
    const trigger = screen.getByRole("combobox");
    expect(trigger).toHaveTextContent("Apple");

    await u.click(trigger);
    await u.click(screen.getByRole("option", { name: "Carrot" }));
    await u.click(screen.getByRole("option", { name: "Water" }));

    // 3 selected, maxTagCount=2 -> shows +1
    expect(trigger).toHaveTextContent("Apple");
    expect(trigger).toHaveTextContent("Carrot");
    expect(trigger).toHaveTextContent("+1");

    // Remove first tag
    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    await u.click(removeButtons[0]);
    expect(trigger).not.toHaveTextContent("Apple");
    expect(trigger).toHaveTextContent("Carrot");
    expect(trigger).toHaveTextContent("Water");
    expect(trigger).not.toHaveTextContent("+1");
  });

  test("virtualizes massive local datasets (50,000 grouped options) and filters locally", async () => {
    const heightSpy = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockReturnValue(260);
    const widthSpy = vi
      .spyOn(HTMLElement.prototype, "offsetWidth", "get")
      .mockReturnValue(300);
    const u = userEvent.setup();
    const massive: AutoSelectOption<number>[] = Array.from(
      { length: 50000 },
      (_, i) => ({
        label: `Item ${i}`,
        value: i,
        group: `Group ${Math.floor(i / 500)}`,
      }),
    );

    try {
      render(<AutoSelect options={massive} placeholder="Massive" />);

      await u.click(screen.getByRole("combobox"));
      const renderedOptions = screen.getAllByRole("option");
      // Virtualizer bounds DOM nodes even for 50,000 items
      expect(renderedOptions.length).toBeGreaterThan(0);
      expect(renderedOptions.length).toBeLessThan(30);

      // Search for a specific item
      const searchInput = screen.getByRole("textbox", {
        name: "Search options",
      });
      await u.type(searchInput, "Item 49999");

      await waitFor(() => {
        expect(
          screen.getByRole("option", { name: "Item 49999" }),
        ).toBeVisible();
      });
      expect(screen.getByText("Group 99")).toBeVisible();
    } finally {
      heightSpy.mockRestore();
      widthSpy.mockRestore();
    }
  });

  test("supports remote paginated loadOptions, infinite scroll, debounced search, and error retry", async () => {
    const u = userEvent.setup();
    let failNext = false;
    const calls: AutoSelectLoadParams[] = [];

    const loadOptions = vi.fn(async (params: AutoSelectLoadParams) => {
      calls.push(params);
      if (failNext) {
        failNext = false;
        throw new Error("Network failure");
      }
      const all = Array.from({ length: 60 }, (_, i) => ({
        label: `Remote ${i}`,
        value: `r-${i}`,
        group: i < 30 ? "Batch A" : "Batch B",
      })).filter(
        (o) =>
          !params.search ||
          o.label.toLowerCase().includes(params.search.toLowerCase()),
      );
      const slice = all.slice(params.offset, params.offset + params.pageSize);
      return {
        options: slice,
        total: all.length,
        hasMore: params.offset + slice.length < all.length,
      };
    });

    render(
      <AutoSelect
        loadOptions={loadOptions}
        pageSize={20}
        searchDebounceMs={20}
        virtual={false}
      />,
    );

    // Does not load before opening
    expect(loadOptions).not.toHaveBeenCalled();

    // Open triggers page 0
    await u.click(screen.getByRole("combobox"));
    expect(
      await screen.findByRole("option", { name: "Remote 0" }),
    ).toBeVisible();
    expect(calls[0].page).toBe(0);
    expect(calls[0].pageSize).toBe(20);

    // Simulate scroll to bottom to load page 1
    const listbox = screen.getByRole("listbox");
    Object.defineProperty(listbox, "scrollHeight", {
      value: 500,
      configurable: true,
    });
    Object.defineProperty(listbox, "clientHeight", {
      value: 200,
      configurable: true,
    });
    Object.defineProperty(listbox, "scrollTop", {
      value: 280,
      configurable: true,
    });
    fireEvent.scroll(listbox);

    expect(
      await screen.findByRole("option", { name: "Remote 25" }),
    ).toBeVisible();
    expect(calls.some((c) => c.page === 1)).toBe(true);

    // Select Remote 25 so it is pinned
    await u.click(screen.getByRole("option", { name: "Remote 25" }));
    expect(screen.getByRole("combobox")).toHaveTextContent("Remote 25");

    // Re-open and test failed search + retry
    await u.click(screen.getByRole("combobox"));
    failNext = true;
    const searchInput = screen.getByRole("textbox", { name: "Search options" });
    await u.type(searchInput, "Remote 5");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Network failure",
    );
    // Selected label in trigger remains intact even during search error
    expect(screen.getByRole("combobox")).toHaveTextContent("Remote 25");

    await u.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("option", { name: "Remote 5" }),
    ).toBeVisible();
  });

  test("supports keyboard navigation skipping group headers and disabled items, plus imperative handle", async () => {
    const ref = createRef<AutoSelectHandle>();
    const onChange = vi.fn();

    render(
      <AutoSelect
        ref={ref}
        options={groupedOptions}
        onChange={onChange}
        searchable={false}
        virtual={false}
      />,
    );

    act(() => {
      ref.current?.open();
    });
    expect(screen.getByRole("listbox")).toBeVisible();

    const trigger = screen.getByRole("combobox");
    // ArrowDown -> Water (index 0, ungrouped)
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "Water" })).toHaveAttribute(
      "data-active",
      "true",
    );

    // ArrowDown -> skips "Fruits" group header, lands on Apple
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "Apple" })).toHaveAttribute(
      "data-active",
      "true",
    );

    // End -> skips disabled Broccoli, lands on Carrot
    fireEvent.keyDown(trigger, { key: "End" });
    expect(screen.getByRole("option", { name: "Carrot" })).toHaveAttribute(
      "data-active",
      "true",
    );

    // Enter selects Carrot and closes
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("carrot", {
      label: "Carrot",
      value: "carrot",
      group: "Vegetables",
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    // Imperative clear
    act(() => {
      ref.current?.clear();
    });
    expect(onChange).toHaveBeenLastCalledWith(undefined, undefined);
  });

  test("renders inline checkbox and radio modes sharing options, grouping, search, and async loadOptions", async () => {
    const u = userEvent.setup();
    const onCheckboxChange = vi.fn();

    render(
      <AutoSelect
        type="checkbox"
        options={groupedOptions}
        defaultValue={["apple"]}
        searchable
        onChange={onCheckboxChange}
      />,
    );

    expect(screen.getByRole("group")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Apple" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Broccoli" })).toBeDisabled();

    await u.click(screen.getByRole("checkbox", { name: "Carrot" }));
    expect(onCheckboxChange).toHaveBeenLastCalledWith(
      ["apple", "carrot"],
      expect.arrayContaining([
        expect.objectContaining({ value: "apple" }),
        expect.objectContaining({ value: "carrot" }),
      ]),
    );

    // Search filters inline checkboxes
    await u.type(screen.getByRole("textbox", { name: "Search options" }), "ban");
    expect(screen.getByRole("checkbox", { name: "Banana" })).toBeVisible();
    expect(
      screen.queryByRole("checkbox", { name: "Carrot" }),
    ).not.toBeInTheDocument();

    // Clear resets selection
    await u.click(screen.getByRole("button", { name: "Clear" }));
    expect(onCheckboxChange).toHaveBeenLastCalledWith([], []);

    const onRadioChange = vi.fn();
    const loadRemote = vi.fn(async () => ({
      options: [
        { label: "Remote A", value: "ra" },
        { label: "Remote B", value: "rb" },
      ],
      hasMore: false,
    }));

    render(
      <AutoSelect
        type="radio"
        loadOptions={loadRemote}
        searchDebounceMs={0}
        onChange={onRadioChange}
      />,
    );

    expect(await screen.findByRole("radio", { name: "Remote A" })).toBeVisible();
    await u.click(screen.getByRole("radio", { name: "Remote B" }));
    expect(onRadioChange).toHaveBeenCalledWith("rb", {
      label: "Remote B",
      value: "rb",
    });

    // Clicking the selected radio again deselects it
    await u.click(screen.getByRole("radio", { name: "Remote B" }));
    expect(onRadioChange).toHaveBeenLastCalledWith(undefined, undefined);
    expect(screen.getByRole("radio", { name: "Remote B" })).not.toBeChecked();
  });

  test("renders checkbox indicator in dropdown multiple mode", async () => {
    const u = userEvent.setup();
    render(
      <AutoSelect
        multiple
        options={groupedOptions}
        defaultValue={["apple"]}
        virtual={false}
      />,
    );

    await u.click(screen.getByRole("combobox"));
    const appleOpt = screen.getByRole("option", { name: "Apple" });
    const bananaOpt = screen.getByRole("option", { name: "Banana" });
    expect(
      appleOpt.querySelector(".auto-select-option-checkbox.is-checked"),
    ).toBeInTheDocument();
    expect(
      bananaOpt.querySelector(".auto-select-option-checkbox:not(.is-checked)"),
    ).toBeInTheDocument();
  });

  test("renders segment mode as a radiogroup pill bar", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();

    render(
      <AutoSelect
        type="segment"
        options={[
          { label: "Day", value: "day" },
          { label: "Week", value: "week" },
          { label: "Month", value: "month", disabled: true },
        ]}
        defaultValue="day"
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Day" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "Month" })).toBeDisabled();

    await u.click(screen.getByRole("radio", { name: "Week" }));
    expect(onChange).toHaveBeenCalledWith("week", {
      label: "Week",
      value: "week",
    });
    expect(screen.getByRole("radio", { name: "Week" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    // Clicking the currently selected segment again deselects it (clearable defaults to true)
    await u.click(screen.getByRole("radio", { name: "Week" }));
    expect(onChange).toHaveBeenLastCalledWith(undefined, undefined);
    expect(screen.getByRole("radio", { name: "Week" })).toHaveAttribute(
      "aria-checked",
      "false",
    );

    // clearable={false} prevents deselecting on re-click
    const onLockedChange = vi.fn();
    render(
      <AutoSelect
        type="segment"
        clearable={false}
        options={[
          { label: "A", value: "a" },
          { label: "B", value: "b" },
        ]}
        defaultValue="a"
        onChange={onLockedChange}
      />,
    );
    await u.click(screen.getByRole("radio", { name: "A" }));
    expect(onLockedChange).toHaveBeenLastCalledWith("a", {
      label: "A",
      value: "a",
    });
    expect(screen.getByRole("radio", { name: "A" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("renders segment mode with multiple selection", async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();

    render(
      <AutoSelect
        type="segment"
        multiple
        options={[
          { label: "Mon", value: "mon" },
          { label: "Tue", value: "tue" },
          { label: "Wed", value: "wed" },
        ]}
        defaultValue={["mon"]}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("group")).toBeInTheDocument();
    const clearBtn = screen.getByRole("button", { name: "Clear" });
    expect(clearBtn.closest(".auto-select-segment-row")).not.toBeNull();
    expect(clearBtn.closest(".auto-select-inline-toolbar")).toBeNull();
    await u.click(screen.getByRole("checkbox", { name: "Tue" }));
    expect(onChange).toHaveBeenLastCalledWith(
      ["mon", "tue"],
      [
        { label: "Mon", value: "mon" },
        { label: "Tue", value: "tue" },
      ],
    );

    await u.click(screen.getByRole("checkbox", { name: "Mon" }));
    expect(onChange).toHaveBeenLastCalledWith(["tue"], [
      { label: "Tue", value: "tue" },
    ]);
  });
});
