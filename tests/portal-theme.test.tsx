import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  AutoDatePicker,
  AutoDialog,
  AutoDialogProvider,
  AutoSelect,
  useAutoDialog,
} from "../src";
import { ActionContextMenu } from "../src/internal/ActionContextMenu";
import { AutoTip } from "../src/internal/AutoTip";
import { Popover } from "../src/internal/Popover";

function DeclaredDialog({ children = "Body" }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Trigger</button>
      <AutoDialog
        open={open}
        onOpenChange={setOpen}
        title="Declared"
        content={children}
      />
    </>
  );
}

function ServiceOpener() {
  const dialog = useAutoDialog();
  return (
    <button onClick={() => dialog.open({ title: "Service", content: "Body" })}>
      Trigger
    </button>
  );
}

function ContextMenuTarget() {
  return (
    <ActionContextMenu
      actions={[{ id: "act", label: "Act" }]}
      item={{}}
      onSelect={() => {}}
    >
      <div>Trigger</div>
    </ActionContextMenu>
  );
}

const find = (selector: string) => () => {
  const element = document.querySelector(selector);
  expect(element).not.toBeNull();
  return element!;
};

interface Surface {
  name: string;
  ui: ReactNode;
  open: (user: UserEvent) => Promise<void>;
  elements: (() => Element)[];
}

const openDialog = (user: UserEvent) => user.click(screen.getByText("Trigger"));

const surfaces: Surface[] = [
  {
    name: "popover",
    ui: (
      <Popover content="Body">
        <button>Trigger</button>
      </Popover>
    ),
    open: (user) => user.click(screen.getByText("Trigger")),
    elements: [find(".auto-popover")],
  },
  {
    name: "tip",
    ui: (
      <AutoTip content="Hint">
        <button>Trigger</button>
      </AutoTip>
    ),
    open: (user) => user.hover(screen.getByText("Trigger")),
    elements: [find(".auto-tip")],
  },
  {
    name: "context menu (right click or keyboard menu key)",
    ui: <ContextMenuTarget />,
    open: async () => {
      fireEvent.contextMenu(screen.getByText("Trigger"));
    },
    elements: [find(".auto-context-menu")],
  },
  {
    name: "context menu (touch long press)",
    ui: <ContextMenuTarget />,
    open: async () => {
      vi.useFakeTimers();
      fireEvent.pointerDown(screen.getByText("Trigger"), {
        pointerType: "touch",
      });
      act(() => {
        vi.advanceTimersByTime(700);
      });
      vi.useRealTimers();
    },
    elements: [find(".auto-context-menu")],
  },
  {
    name: "declarative dialog",
    ui: <DeclaredDialog />,
    open: openDialog,
    elements: [find(".auto-overlay"), find(".auto-overlay-backdrop")],
  },
  {
    name: "useAutoDialog() dialog",
    ui: (
      <AutoDialogProvider>
        <ServiceOpener />
      </AutoDialogProvider>
    ),
    open: openDialog,
    elements: [find(".auto-overlay"), find(".auto-overlay-backdrop")],
  },
  {
    name: "select menu",
    ui: <AutoSelect options={[{ label: "One", value: 1 }]} />,
    open: (user) => user.click(screen.getByRole("combobox")),
    elements: [find(".auto-select-menu")],
  },
  {
    name: "date panel",
    ui: <AutoDatePicker aria-label="Day" />,
    open: (user) => user.click(screen.getByLabelText("Day")),
    elements: [find(".auto-date-popover")],
  },
];

afterEach(() => {
  vi.useRealTimers();
  document.documentElement.removeAttribute("data-auto-theme");
});

describe.each(surfaces)("$name", ({ ui, open, elements }) => {
  test.each([
    [
      "a dark subtree",
      "dark",
      <div key="dark" data-auto-theme="dark">
        {ui}
      </div>,
    ],
    [
      "a light subtree inside a dark one",
      "light",
      <div key="light" data-auto-theme="dark">
        <div data-auto-theme="light">{ui}</div>
      </div>,
    ],
  ])("copies the theme of %s", async (_, theme, themed) => {
    const user = userEvent.setup();
    render(themed);
    await open(user);
    await waitFor(() => {
      for (const element of elements)
        expect(element()).toHaveAttribute("data-auto-theme", theme);
    });
  });

  test("copies nothing when the theme is set on <html>", async () => {
    document.documentElement.setAttribute("data-auto-theme", "dark");
    const user = userEvent.setup();
    render(ui);
    await open(user);
    await waitFor(() => {
      for (const element of elements)
        expect(element()).not.toHaveAttribute("data-auto-theme");
    });
  });
});

test("a popup inside a themed dialog inherits the theme from the dialog", async () => {
  const user = userEvent.setup();
  render(
    <div data-auto-theme="dark">
      <DeclaredDialog>
        <Popover content="Nested body">
          <button>Nested</button>
        </Popover>
      </DeclaredDialog>
    </div>,
  );
  await user.click(screen.getByText("Trigger"));
  await user.click(screen.getByText("Nested"));
  const popover = (await screen.findByText("Nested body")).closest(
    ".auto-popover",
  )!;
  expect(popover.closest("[data-auto-theme]")).toBe(
    screen.getByTestId("rac-dialog"),
  );
});

test("a closed dialog leaves nothing behind where it was declared", async () => {
  const user = userEvent.setup();
  const { container } = render(
    <div data-auto-theme="dark">
      <DeclaredDialog />
    </div>,
  );
  const closed = container.innerHTML;
  await user.click(screen.getByText("Trigger"));
  await user.click(screen.getByTestId("rac-dialog-close"));
  await waitFor(() =>
    expect(screen.queryByTestId("rac-dialog")).not.toBeInTheDocument(),
  );
  expect(container.innerHTML).toBe(closed);
});
