import { test, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  AutoDialog,
  AutoDialogProvider,
  useAutoDialog,
  type DialogHandle,
} from "../src/components/AutoDialog";

test("root width and drag position are restored after fullscreen", () => {
  const view = (width?: number, rootWidth?: string) => (
    <AutoDialog
      open
      onOpenChange={vi.fn()}
      title="Editor"
      description="Dialog layout test"
      draggable
      width={width}
      styles={{ root: { width: rootWidth, transform: "scale(2)" } }}
    />
  );
  const { rerender } = render(view());
  const dialog = screen.getByRole("dialog");
  expect(dialog.style.width).toBe("560px");
  rerender(view(640));
  expect(dialog.style.width).toBe("640px");
  rerender(view(640, "70vw"));
  expect(dialog.style.width).toBe("70vw");
  expect(dialog.style.transform).toBe(
    "translate(calc(-50% + 0px),calc(-50% + 0px))",
  );

  const header = screen.getByRole("heading", { name: "Editor" }).parentElement!;
  header.setPointerCapture = vi.fn();
  fireEvent.pointerDown(header, { pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(header, { pointerId: 1, clientX: 30, clientY: 40 });
  fireEvent.pointerUp(header, { pointerId: 1 });
  const dragged = "translate(calc(-50% + 20px),calc(-50% + 30px))";
  expect(dialog.style.transform).toBe(dragged);

  const toggle = screen.getByRole("button", { name: "Toggle fullscreen" });
  fireEvent.click(toggle);
  expect(dialog).toHaveClass("auto-dialog-full");
  expect(dialog.style.width).toBe("");
  expect(dialog.style.transform).toBe("");
  fireEvent.click(toggle);
  expect(dialog).not.toHaveClass("auto-dialog-full");
  expect(dialog.style.width).toBe("70vw");
  expect(dialog.style.transform).toBe(dragged);
});

function Launcher({
  submit,
}: {
  submit: (v: { name: string }) => Promise<void>;
}) {
  const dialog = useAutoDialog();
  return (
    <button
      onClick={() =>
        dialog.open({
          title: "Edit user",
          fields: [{ name: "name", label: "Name", required: true }],
          defaultValue: { name: "" },
          draftKey: "user",
          onSubmit: submit,
        })
      }
    >
      Open
    </button>
  );
}
test("failed submit preserves input, cancel saves draft, successful submit clears it", async () => {
  const submit = vi
      .fn()
      .mockRejectedValueOnce(new Error("Save failed"))
      .mockResolvedValue(undefined),
    u = userEvent.setup();
  render(
    <AutoDialogProvider>
      <Launcher submit={submit} />
    </AutoDialogProvider>,
  );
  await u.click(screen.getByText("Open"));
  await u.type(screen.getByRole("textbox", { name: "Name" }), "Zhang San");
  await u.click(screen.getByText("OK"));
  expect(await screen.findByText("Save failed")).toBeVisible();
  expect(screen.getByRole("dialog")).toBeVisible();
  await u.click(screen.getByText("Cancel"));
  await u.click(screen.getByText("Open"));
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
    "Zhang San",
  );
  await u.click(screen.getByText("OK"));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await u.click(screen.getByText("Open"));
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
});

// Audit 1.6: crypto.randomUUID() throws on non-secure contexts (plain HTTP
// LAN IPs), where the API is unavailable. Opening a dialog must still work.
test("opens a dialog when crypto.randomUUID is unavailable", async () => {
  const proto = Object.getPrototypeOf(crypto) as {
    randomUUID?: () => string;
  };
  const original = proto.randomUUID;
  const hadOwn = Object.prototype.hasOwnProperty.call(proto, "randomUUID");
  const own = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
  const unset = { value: undefined, configurable: true };
  if (hadOwn) {
    Object.defineProperty(proto, "randomUUID", unset);
  }
  Object.defineProperty(crypto, "randomUUID", unset);
  try {
    const u = userEvent.setup();
    render(
      <AutoDialogProvider>
        <Launcher submit={vi.fn().mockResolvedValue(undefined)} />
      </AutoDialogProvider>,
    );
    await u.click(screen.getByText("Open"));
    expect(screen.getByTestId("rac-dialog")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
  } finally {
    delete (crypto as { randomUUID?: unknown }).randomUUID;
    if (own) Object.defineProperty(crypto, "randomUUID", own);
    if (hadOwn && original) {
      Object.defineProperty(proto, "randomUUID", {
        value: original,
        configurable: true,
        writable: true,
      });
    }
  }
});

test("data-loss prevention guards Escape while explicit cancel still closes with context", async () => {
  const onClose = vi.fn();
  const beforeClose = vi.fn().mockReturnValue(true);
  const user = userEvent.setup();
  function GuardedLauncher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          dialog.open({
            title: "Guarded editor",
            fields: [{ name: "name", label: "Name" }],
            defaultValue: { name: "" },
            preventDataLoss: true,
            beforeClose,
            onClose,
          })
        }
      >
        Open guarded
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <GuardedLauncher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open guarded"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenLastCalledWith("close", {
    cause: "escape",
    dirty: false,
  });

  await user.click(screen.getByText("Open guarded"));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "draft");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(beforeClose).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText("Cancel"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenLastCalledWith("cancel", {
    cause: "cancel",
    dirty: true,
  });
});

test("backdrop dismissal can be disabled independently", async () => {
  const user = userEvent.setup();
  const beforeClose = vi.fn().mockReturnValue(true);
  function BackdropLauncher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          dialog.open({
            title: "Backdrop editor",
            content: "Content",
            closeOnBackdrop: false,
            beforeClose,
          })
        }
      >
        Open backdrop
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <BackdropLauncher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open backdrop"));
  await user.click(document.querySelector(".auto-overlay-backdrop")!);
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(beforeClose).not.toHaveBeenCalled();
});

test("enabled backdrop and Escape dismissals report their causes", async () => {
  const onClose = vi.fn();
  const user = userEvent.setup();
  function Launcher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          dialog.open({ title: "Defaults", content: "Content", onClose })
        }
      >
        Open
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <Launcher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open"));
  // A real pointer sequence; Radix ignores synthetic pointerdown events.
  await user.click(document.querySelector(".auto-overlay-backdrop")!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenLastCalledWith("close", {
    cause: "backdrop",
    dirty: false,
  });
  await user.click(screen.getByText("Open"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenLastCalledWith("close", {
    cause: "escape",
    dirty: false,
  });
});

test("closeOnEscape keeps the dialog open until the close button is used", async () => {
  const onClose = vi.fn();
  const user = userEvent.setup();
  function Launcher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          dialog.open({
            title: "No escape",
            content: "Content",
            closeOnEscape: false,
            onClose,
          })
        }
      >
        Open
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <Launcher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open"));
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeVisible();
  expect(onClose).not.toHaveBeenCalled();
  await user.click(screen.getByTestId("rac-dialog-close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenLastCalledWith("close", {
    cause: "close-button",
    dirty: false,
  });
});

test("programmatic close reports its cause", async () => {
  const beforeClose = vi.fn().mockReturnValue(true);
  const user = userEvent.setup();
  let handle: DialogHandle | undefined;
  function Launcher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          (handle = dialog.open({
            title: "Handle",
            content: "Content",
            beforeClose,
          }))
        }
      >
        Open
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <Launcher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open"));
  await act(() => handle!.close());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(beforeClose).toHaveBeenLastCalledWith("close", {
    cause: "programmatic",
    dirty: false,
  });
});

test("submit reports dirty edits", async () => {
  const beforeClose = vi.fn().mockReturnValue(true);
  const user = userEvent.setup();
  function Launcher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          dialog.open({
            title: "Edit",
            fields: [{ name: "name", label: "Name" }],
            defaultValue: { name: "" },
            beforeClose,
          })
        }
      >
        Open
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <Launcher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open"));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "edit");
  await user.click(screen.getByTestId("rac-ok"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(beforeClose).toHaveBeenLastCalledWith("submit", {
    cause: "submit",
    dirty: true,
  });
});

test("content-only dialogs are never dirty under preventDataLoss", async () => {
  const onClose = vi.fn();
  const user = userEvent.setup();
  function Launcher() {
    const dialog = useAutoDialog();
    return (
      <button
        onClick={() =>
          dialog.open({
            title: "Content only",
            content: "Content",
            preventDataLoss: true,
            onClose,
          })
        }
      >
        Open
      </button>
    );
  }
  render(
    <AutoDialogProvider>
      <Launcher />
    </AutoDialogProvider>,
  );
  await user.click(screen.getByText("Open"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenLastCalledWith("close", {
    cause: "escape",
    dirty: false,
  });
});
