import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AutoDialog, AutoSelect } from "../src";
import { ActionContextMenu } from "../src/internal/ActionContextMenu";
import { Popover } from "../src/internal/Popover";

// Escape belongs to the popup on top. Closing the dialog under it would drop
// whatever the user had typed.

const options = [
  { label: "North", value: "north" },
  { label: "South", value: "south" },
];

const calendar = () => screen.queryByRole("dialog", { name: "Choose date" });

test("Escape closes the calendar first and the dialog second", async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <AutoDialog<{ day: string }>
      open
      onOpenChange={onOpenChange}
      title="Edit"
      fields={[{ name: "day", label: "Day", type: "date" }]}
    />,
  );
  await user.click(screen.getByLabelText("Day"));
  expect(calendar()).toBeInTheDocument();

  await user.keyboard("{Escape}");
  expect(calendar()).not.toBeInTheDocument();
  expect(onOpenChange).not.toHaveBeenCalled();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

test("Escape closes the select menu first and returns focus to its trigger", async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <AutoDialog
      open
      onOpenChange={onOpenChange}
      title="Edit"
      content={
        <AutoSelect aria-label="Region" options={options} />
      }
    />,
  );
  const trigger = screen.getByRole("combobox", { name: "Region" });
  await user.click(trigger);
  expect(screen.getByRole("listbox")).toBeInTheDocument();

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(onOpenChange).not.toHaveBeenCalled();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

test("Escape peels stacked popups one at a time", async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <AutoDialog
      open
      onOpenChange={onOpenChange}
      title="Edit"
      content={
        <Popover content={<AutoSelect aria-label="Region" options={options} />}>
          <button type="button">Filters</button>
        </Popover>
      }
    />,
  );
  const filters = screen.getByRole("button", { name: "Filters" });
  await user.click(filters);
  await user.click(screen.getByRole("combobox", { name: "Region" }));
  expect(screen.getByRole("listbox")).toBeInTheDocument();

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(
    screen.getByRole("combobox", { name: "Region" }),
  ).toBeInTheDocument();

  await user.keyboard("{Escape}");
  expect(
    screen.queryByRole("combobox", { name: "Region" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(filters).toHaveFocus());
  expect(onOpenChange).not.toHaveBeenCalled();

  await user.keyboard("{Escape}");
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

test("Escape closes a context menu without closing the dialog", async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <AutoDialog
      open
      onOpenChange={onOpenChange}
      title="Edit"
      content={
        <ActionContextMenu
          item="row"
          actions={[{ id: "copy", label: "Copy" }]}
          onSelect={() => {}}
        >
          <div>Target</div>
        </ActionContextMenu>
      }
    />,
  );
  fireEvent.contextMenu(screen.getByText("Target"));
  expect(await screen.findByRole("menu")).toBeInTheDocument();

  await user.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.queryByRole("menu")).not.toBeInTheDocument(),
  );
  expect(onOpenChange).not.toHaveBeenCalled();
});

// An IME uses Escape to cancel the text being composed.
test("Escape during IME composition leaves the menu and the dialog open", async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <AutoDialog
      open
      onOpenChange={onOpenChange}
      title="Edit"
      content={
        <AutoSelect aria-label="Region" options={options} searchable />
      }
    />,
  );
  await user.click(screen.getByRole("combobox", { name: "Region" }));
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Search options" }), {
    key: "Escape",
    isComposing: true,
  });
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  expect(onOpenChange).not.toHaveBeenCalled();
});
