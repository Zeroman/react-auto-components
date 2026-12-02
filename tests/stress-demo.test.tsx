import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { detectLocale } from "../examples/stress-demo/src/i18n";
import { ChatStress } from "../examples/stress-demo/src/pages/ChatStress";
import { useStressRun } from "../examples/stress-demo/src/useStressRun";
import { TabsStress } from "../examples/stress-demo/src/pages/TabsStress";

// Exercise the demo against the current library source.
vi.mock("@zeroman.yang/react-auto-components", () => import("../src"));

afterEach(() => {
  vi.useRealTimers();
});

test("a reply from the previous stress conversation cannot append after reload", async () => {
  vi.useFakeTimers();
  render(<ChatStress />);
  const send = (text: string) => {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  };
  send("old conversation");
  fireEvent.click(screen.getByRole("button", { name: "Rebuild conversation" }));
  send("new conversation");
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "next draft" },
  });
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(screen.getByRole("textbox")).toHaveValue("next draft");
  fireEvent.click(screen.getByRole("button", { name: "Append 500" }));
  // The new conversation contains exactly one accepted message and its echo.
  expect(screen.getByText("Appended 500 · total 10502")).toBeInTheDocument();
});

test("reducing the stress tab count cancels the previous run", () => {
  vi.useFakeTimers();
  render(<TabsStress />);
  const count = screen.getByRole("combobox");
  fireEvent.change(count, { target: { value: "80" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Switch twice through all tabs" }),
  );
  act(() => vi.advanceTimersByTime(40));
  expect(screen.getByText("path t-2")).toBeInTheDocument();
  fireEvent.change(count, { target: { value: "20" } });
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByText("path t-1")).toBeInTheDocument();
  expect(screen.getByText(/Stopped · 1\/160/)).toBeInTheDocument();
});

test("leaving a stress page cancels its scheduled operations", () => {
  vi.useFakeTimers();
  const tick = vi.fn();
  const { result, unmount } = renderHook(useStressRun);
  act(() => result.current.start(40, 50, tick));
  act(() => vi.advanceTimersByTime(50));
  expect(tick).toHaveBeenCalledTimes(1);
  unmount();
  vi.advanceTimersByTime(2000);
  expect(tick).toHaveBeenCalledTimes(1);
});

test("the stress demo follows supported browser languages in preference order", () => {
  expect(detectLocale(["fr", "zh-Hans", "en"])).toBe("zh-CN");
  expect(detectLocale(["en-GB", "zh-CN"])).toBe("en");
  expect(detectLocale(["zh-TW"])).toBe("zh-CN");
  expect(detectLocale(["fr"])).toBe("en");
  expect(detectLocale([])).toBe("en");
});
