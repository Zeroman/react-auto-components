import { render, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { AutoTable, emptyQuery, type TableQuery } from "../src";

const initial: TableQuery = {
  pageIndex: 0,
  pageSize: 10,
  sort: [],
  filter: emptyQuery,
};

test("a remote source receives both signs of zero", async () => {
  const values: unknown[] = [];
  const source = async ({ filter }: TableQuery) => {
    if (filter.kind === "condition") values.push(filter.value);
    return { rows: [], total: 0 };
  };
  const table = (value: number) => (
    <AutoTable<{ id: string; n: number }>
      id="remote-zero"
      rowKey="id"
      columns={[{ key: "n" }]}
      dataSource={source}
      persistence={false}
      query={{
        ...initial,
        filter: { kind: "condition", field: "n", operator: "eq", value },
      }}
    />
  );
  const view = render(table(-0));
  await waitFor(() => expect(values).toEqual([-0]));
  view.rerender(table(0));
  await waitFor(() => expect(values).toEqual([-0, 0]));
});
