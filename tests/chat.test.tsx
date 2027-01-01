import { createRef } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import {
  AutoChat,
  type AutoChatHandle,
  type AutoChatMessage,
} from "../src/components/AutoChat";
import { AutoConfigProvider } from "../src/core/AutoConfigProvider";

const messages: AutoChatMessage[] = [
  { id: "one", role: "assistant", content: "Hello" },
];
const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const editor = () => screen.getByRole("textbox", { name: "Message" });

describe("AutoChat", () => {
  test("delegates rich messages and actions with the original typed data", () => {
    const rich = [
      { id: "one", role: "tool" as const, content: "unused", result: 42 },
    ];
    const action = vi.fn();
    render(
      <AutoChat
        messages={rich}
        renderMessage={(message) => <output>{message.result}</output>}
        renderActions={(message) => (
          <button onClick={() => action(message.id)}>Inspect</button>
        )}
      />,
    );
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.queryByText("unused")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Inspect"));
    expect(action).toHaveBeenCalledWith("one");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
  test("treats markup strings as text", () => {
    render(
      <AutoChat
        messages={[
          { id: "x", role: "user", content: '<img src=x onerror="alert(1)">' },
        ]}
      />,
    );
    expect(
      screen.getByText('<img src=x onerror="alert(1)">'),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
  test("sends once, preserving whitespace, then clears accepted draft", async () => {
    const done = deferred();
    const onSend = vi.fn(() => done.promise);
    render(<AutoChat messages={messages} onSend={onSend} />);
    fireEvent.change(editor(), { target: { value: "  hello\nworld  " } });
    fireEvent.keyDown(editor(), { key: "Enter" });
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(onSend).toHaveBeenCalledExactlyOnceWith("  hello\nworld  ");
    await act(async () => done.resolve());
    expect(editor()).toHaveValue("");
  });
  test("failed sends retain the draft and surface a safe translated error", async () => {
    const error = new Error("private transport detail");
    const onError = vi.fn();
    render(
      <AutoChat
        messages={[]}
        onSend={() => Promise.reject(error)}
        onSendError={onError}
      />,
    );
    fireEvent.change(editor(), { target: { value: "retry me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByRole("alert");
    expect(editor()).toHaveValue("retry me");
    expect(screen.queryByText(error.message)).not.toBeInTheDocument();
    expect(onError).toHaveBeenCalledWith(error);
  });
  test("does not erase a new draft typed while a send is pending", async () => {
    const done = deferred();
    render(
      <AutoChat
        messages={[]}
        onSend={() => done.promise}
        defaultValue="first"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.change(editor(), { target: { value: "next" } });
    await act(async () => done.resolve());
    expect(editor()).toHaveValue("next");
  });
  test("IME, Shift+Enter and disabled keyboard sending do not submit", () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <AutoChat messages={[]} onSend={onSend} defaultValue="Hello" />,
    );
    fireEvent.compositionStart(editor());
    fireEvent.keyDown(editor(), { key: "Enter" });
    fireEvent.compositionEnd(editor());
    fireEvent.keyDown(editor(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(editor(), { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(editor(), { key: "Enter", shiftKey: true });
    rerender(<AutoChat messages={[]} onSend={onSend} sendOnEnter={false} />);
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });
  test("controlled drafts notify the host without changing the supplied value", async () => {
    const onValueChange = vi.fn();
    render(
      <AutoChat
        messages={[]}
        value="controlled"
        onValueChange={onValueChange}
        onSend={() => {}}
      />,
    );
    fireEvent.change(editor(), { target: { value: "edited" } });
    expect(onValueChange).toHaveBeenCalledWith("edited");
    expect(editor()).toHaveValue("controlled");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(onValueChange).toHaveBeenCalledWith(""));
    expect(editor()).toHaveValue("controlled");
  });
  test("stops generation and blocks new submissions while generating", () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    render(
      <AutoChat
        messages={messages}
        onSend={onSend}
        onStop={onStop}
        generating
        defaultValue="later"
      />,
    );
    fireEvent.keyDown(editor(), { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onSend).not.toHaveBeenCalled();
    expect(onStop).toHaveBeenCalledOnce();
  });
  test("switching conversations isolates pending completion and local draft", async () => {
    const done = deferred();
    const onValueChange = vi.fn();
    const { rerender } = render(
      <AutoChat
        conversationKey="a"
        messages={[]}
        onSend={() => done.promise}
        onValueChange={onValueChange}
        defaultValue="old"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    rerender(
      <AutoChat
        conversationKey="b"
        messages={[]}
        onSend={() => {}}
        onValueChange={onValueChange}
        defaultValue="new"
      />,
    );
    await act(async () => done.resolve());
    expect(editor()).toHaveValue("new");
    expect(onValueChange).not.toHaveBeenCalled();
  });
  test("older-history requests are deduplicated and failures allow retry", async () => {
    const done = deferred();
    const onLoadOlder = vi.fn(() => done.promise);
    const onLoadError = vi.fn();
    render(
      <AutoChat
        messages={messages}
        hasMore
        onLoadOlder={onLoadOlder}
        onLoadError={onLoadError}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Load earlier messages" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Loading…" }));
    expect(onLoadOlder).toHaveBeenCalledOnce();
    const failure = new Error("failed");
    await act(async () => done.reject(failure));
    expect(onLoadError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Earlier messages could not be loaded",
    );
    const retry = screen.getByRole("button", { name: "Load earlier messages" });
    expect(retry).toBeEnabled();
    expect(retry).toHaveAccessibleDescription(
      "Earlier messages could not be loaded. Try again.",
    );
    expect(screen.getByRole("log")).not.toContainElement(
      screen.getByRole("alert"),
    );
    onLoadOlder.mockResolvedValueOnce(undefined);
    fireEvent.click(retry);
    await waitFor(() => expect(retry).toBeEnabled());
    expect(onLoadOlder).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(retry).not.toHaveAttribute("aria-describedby");
  });
  test("labels use provider translations and explicit overrides, with focus handle", () => {
    const ref = createRef<AutoChatHandle>();
    render(
      <AutoConfigProvider
        config={{
          t: (key, fallback) => (key === "chat.send" ? "Send" : fallback!),
        }}
      >
        <AutoChat
          ref={ref}
          messages={[]}
          onSend={() => {}}
          labels={{ composer: "Type a message" }}
        />
      </AutoConfigProvider>,
    );
    expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
    act(() => ref.current?.focusComposer());
    expect(
      screen.getByRole("textbox", { name: "Type a message" }),
    ).toHaveFocus();
    expect(ref.current?.getScrollElement()).toBe(screen.getByRole("log"));
  });
  test("blank drafts and disabled composers do not send", () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <AutoChat messages={[]} onSend={onSend} defaultValue={" \n "} />,
    );
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    rerender(<AutoChat messages={[]} onSend={onSend} value="text" disabled />);
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });
});

test("a render before scroll delivery respects pending movement and prepended rows", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...messages[0],
    id: String(i),
  }));
  const ref = createRef<AutoChatHandle>();
  const { rerender } = render(<AutoChat ref={ref} messages={rows} />);
  const log = screen.getByRole("log");
  Object.defineProperties(log, {
    clientHeight: { value: 200 },
    scrollHeight: {
      get: () => log.querySelectorAll("[data-chat-id]").length * 100,
    },
  });
  const original = HTMLElement.prototype.getBoundingClientRect;
  const geometry = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (!this.hasAttribute("data-chat-id")) return original.call(this);
      const top =
        Array.from(this.parentElement!.children).indexOf(this) * 100 -
        log.scrollTop;
      return new DOMRect(0, top, 300, 100);
    });
  try {
    log.scrollTop = 800;
    fireEvent.scroll(log);
    log.scrollTop = 350;
    rerender(
      <AutoChat
        ref={ref}
        messages={[...rows, { ...messages[0], id: "new" }]}
      />,
    );
    expect(log.scrollTop).toBe(350);
    log.scrollTop = 240;
    rerender(
      <AutoChat
        ref={ref}
        messages={[{ ...messages[0], id: "older" }, ...rows]}
      />,
    );
    expect(log.scrollTop).toBe(340);
    act(() => {
      ref.current!.scrollToMessage("5");
    });
    rerender(
      <AutoChat
        ref={ref}
        messages={[{ ...messages[0], id: "older" }, ...rows]}
      />,
    );
    expect(log.scrollTop).toBe(600);
  } finally {
    geometry.mockRestore();
  }
});

test.each([false, true])(
  "retyping the submitted text creates a new draft (controlled=%s)",
  async (controlled) => {
    const done = deferred();
    const changed = vi.fn();
    const props = {
      messages: [],
      defaultValue: "again",
      onSend: () => done.promise,
      onValueChange: changed,
    };
    const { rerender } = render(
      <AutoChat {...props} value={controlled ? "again" : undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    for (const text of ["", "again"]) {
      if (controlled) rerender(<AutoChat {...props} value={text} />);
      else fireEvent.change(editor(), { target: { value: text } });
    }
    changed.mockClear();
    await act(async () => done.resolve());
    expect(editor()).toHaveValue("again");
    expect(changed).not.toHaveBeenCalled();
  },
);

test.each([
  [undefined, "default"],
  [1, "1"],
] as const)(
  "distinct conversation keys %s and %s isolate drafts",
  async (from, to) => {
    const done = deferred();
    const changed = vi.fn();
    const props = {
      messages: [],
      onSend: () => done.promise,
      onValueChange: changed,
    };
    const { rerender } = render(
      <AutoChat {...props} conversationKey={from} defaultValue="old" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    rerender(<AutoChat {...props} conversationKey={to} defaultValue="new" />);
    await act(async () => done.resolve());
    expect(editor()).toHaveValue("new");
    expect(changed).not.toHaveBeenCalled();
  },
);

test("late rejection reports the previous send without marking the new draft invalid", async () => {
  const done = deferred();
  const error = new Error("private transport detail");
  const onSendError = vi.fn();
  const onSend = vi.fn().mockReturnValueOnce(done.promise);
  render(
    <AutoChat
      messages={[]}
      defaultValue="first"
      onSend={onSend}
      onSendError={onSendError}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  fireEvent.change(editor(), { target: { value: "second" } });
  await act(async () => done.reject(error));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "The previous message could not be sent.",
  );
  expect(editor()).not.toHaveAttribute("aria-describedby");
  expect(editor()).toHaveValue("second");
  expect(onSendError).toHaveBeenCalledExactlyOnceWith(error);
  expect(screen.queryByText(error.message)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(editor()).toHaveValue(""));
  expect(onSend).toHaveBeenLastCalledWith("second");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("replacing a controlled draft dismisses its previous retry prompt", async () => {
  const props = {
    messages: [],
    onSend: () => Promise.reject(new Error("rejected")),
  };
  const { rerender } = render(<AutoChat {...props} value="first" />);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  const alert = await screen.findByRole("alert");
  expect(editor()).toHaveAttribute("aria-describedby", alert.id);
  rerender(<AutoChat {...props} value="next" />);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(editor()).not.toHaveAttribute("aria-describedby");
});

test("a retyped identical draft gets the previous-send label on late rejection", async () => {
  const done = deferred();
  render(
    <AutoChat
      messages={[]}
      defaultValue="again"
      onSend={() => done.promise}
      labels={{ previousSendError: "Earlier send failed" }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  fireEvent.change(editor(), { target: { value: "" } });
  fireEvent.change(editor(), { target: { value: "again" } });
  await act(async () => done.reject(new Error("rejected")));
  expect(screen.getByRole("alert")).toHaveTextContent("Earlier send failed");
  expect(editor()).toHaveValue("again");
  expect(editor()).not.toHaveAttribute("aria-describedby");
});

test("history loading is opt-in and fires once per entry into the top zone", async () => {
  const load = vi.fn();
  const view = (threshold?: number, hasMore = true) => (
    <AutoChat
      messages={messages}
      hasMore={hasMore}
      onLoadOlder={load}
      loadOlderThreshold={threshold}
    />
  );
  const { rerender } = render(view());
  const log = screen.getByRole("log");
  Object.defineProperties(log, {
    scrollHeight: { value: 500, configurable: true },
    clientHeight: { value: 200 },
  });
  const scroll = async (top: number) => {
    log.scrollTop = top;
    await act(async () => {
      fireEvent.scroll(log);
    });
  };
  await scroll(0);
  expect(load).not.toHaveBeenCalled();
  rerender(view(24));
  await scroll(25);
  await scroll(24);
  await scroll(0);
  expect(load).toHaveBeenCalledTimes(1);
  await scroll(80);
  await scroll(5);
  expect(load).toHaveBeenCalledTimes(2);
  rerender(view(24, false));
  await scroll(80);
  await scroll(0);
  rerender(view(24));
  Object.defineProperty(log, "scrollHeight", { value: 220 });
  await scroll(0);
  expect(load).toHaveBeenCalledTimes(2);
});

test("failed scroll loads wait for an explicit retry", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("offline"));
  render(
    <AutoChat
      messages={messages}
      hasMore
      onLoadOlder={load}
      loadOlderThreshold={0}
    />,
  );
  const log = screen.getByRole("log");
  Object.defineProperties(log, {
    scrollHeight: { value: 500 },
    clientHeight: { value: 200 },
  });
  fireEvent.scroll(log);
  await screen.findByRole("alert");
  fireEvent.scroll(log, { target: { scrollTop: 100 } });
  fireEvent.scroll(log, { target: { scrollTop: 0 } });
  expect(load).toHaveBeenCalledOnce();
  fireEvent.click(
    screen.getByRole("button", { name: "Load earlier messages" }),
  );
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(load).toHaveBeenCalledTimes(2);
});
