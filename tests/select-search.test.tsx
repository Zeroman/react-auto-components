import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AutoSelect } from "../src";
import {
  createOptionFilter,
  filterSelectOptions,
} from "../src/components/AutoSelect/grouping";

const options = Array.from({ length: 5000 }, (_, i) => ({
  label: (i % 2 ? "北京" : "上海") + " Item " + i,
  value: i,
  group: i % 3 === 0 ? " 华东 ABC " : undefined,
}));

test("indexed results match a fresh scan through narrowing, erasing and unrelated searches", () => {
  const find = createOptionFilter(options);
  for (const q of [
    "北",
    "北京",
    " 北京 itEM 3 ",
    "北京 item 301",
    "北京",
    "abc",
    "华东",
    "  ",
    "上海",
    "a",
    "aB",
    "b",
    "不存在",
    "上海 ITEM 2",
    "",
  ]) {
    const actual = find(q),
      expected = filterSelectOptions(options, q);
    expect(actual.map((x) => x.value)).toEqual(expected.map((x) => x.value));
    expect(actual.every((x, i) => x === expected[i])).toBe(true);
  }
});
test("local search reuses normalized labels on subsequent keystrokes", () => {
  const find = createOptionFilter(options);
  const normalize = vi.spyOn(String.prototype, "toLocaleLowerCase");
  let count;
  try {
    find("北京");
    normalize.mockClear();
    find("北京 item 5");
    find("上海");
    count = normalize.mock.calls.length;
  } finally {
    normalize.mockRestore();
  }
  expect(count).toBeLessThan(10);
});
test("replacement options and custom filters cannot reuse stale matches", () => {
  const initial = options.slice(-4);
  const view = render(<AutoSelect virtual={false} options={initial} />);
  fireEvent.click(screen.getByRole("combobox"));
  const search = screen.getByRole("textbox", { name: "Search options" });
  fireEvent.change(search, { target: { value: "  ItEm 4999  " } });
  expect(screen.getByRole("option")).toHaveTextContent("北京 Item 4999");
  view.rerender(<AutoSelect virtual={false} options={options} />);
  expect(screen.getByRole("option")).toHaveTextContent("北京 Item 4999");
  const next = options.slice();
  next[4999] = { ...next[4999], label: "New label" };
  view.rerender(<AutoSelect virtual={false} options={next} />);
  expect(screen.queryByRole("option")).toBeNull();
  const custom = vi.fn(
    (option: { value: number }, q: string) =>
      option.value === 4999 && q === "  ItEm 4999  ",
  );
  view.rerender(
    <AutoSelect virtual={false} options={next} filterOption={custom} />,
  );
  expect(screen.getByRole("option")).toHaveTextContent("New label");
  view.rerender(<AutoSelect virtual={false} options={next} />);
  expect(screen.queryByRole("option")).toBeNull();
});
