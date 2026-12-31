import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import * as main from "../src";
import * as zm from "../src/adapters/zmApi";
import {
  ApiProblemError,
  AutoTable,
  apiProblemMeta,
  emptyQuery,
  getDataSourceCapabilities,
  type DataSource,
} from "../src";

type Row = { id: string };

const load = (source: DataSource<Row>) =>
  source(
    { pageIndex: 0, pageSize: 10, filter: emptyQuery, sort: [] },
    { signal: new AbortController().signal },
  );

const problemFetch = (body: object) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status: 400,
        headers: { "Content-Type": "application/problem+json" },
      }),
  ) as unknown as typeof fetch;

function renderFailing(error: unknown) {
  render(
    <AutoTable<Row>
      id="invalid-query"
      rowKey="id"
      columns={[{ key: "id", label: "ID" }]}
      dataSource={async () => {
        throw error;
      }}
      persistence={false}
      virtual={false}
    />,
  );
  return screen.findByRole("alert");
}

test("the deprecated main-entry exports are the zm-api subpath functions", () => {
  expect(main.createZmApiDataSource).toBe(zm.createZmApiDataSource);
  expect(main.serializeZmApiRsql).toBe(zm.serializeZmApiRsql);
});

describe("invalidQuery marker", () => {
  test.each([
    ["an Error with invalidQuery", Object.assign(new Error("bad"), { invalidQuery: true })],
    ["a plain object with invalidQuery", { detail: "bad", invalidQuery: true }],
    ["ApiProblemError with invalidQuery", new ApiProblemError({ status: 422, detail: "bad", invalidQuery: true })],
    ["the legacy errorCode", Object.assign(new Error("bad"), { errorCode: "invalid_rsql" })],
    ["a legacy problem object", { detail: "bad", error_code: "invalid_rsql" }],
  ])("%s offers Clear filters", async (_name, error) => {
    expect(apiProblemMeta(error).invalidQuery).toBe(true);
    const alert = await renderFailing(error);
    expect(alert.textContent).toContain("bad");
    expect(screen.getByTestId("rac-clear-filters")).toBeInTheDocument();
    expect(screen.queryByTestId("rac-retry")).toBeNull();
  });

  test("shows detail and request_id for a marked error", async () => {
    const alert = await renderFailing(
      new ApiProblemError({
        status: 422,
        detail: "Unknown column",
        requestId: "req-marked",
        invalidQuery: true,
      }),
    );
    expect(alert.textContent).toContain("Unknown column (request_id: req-marked)");
  });

  test.each([
    ["an unmarked Error", new Error("bad")],
    ["a truthy non-boolean marker", { detail: "bad", invalidQuery: "yes" }],
    ["another error code", new ApiProblemError({ status: 400, detail: "bad", errorCode: "timeout" })],
  ])("%s offers Retry", async (_name, error) => {
    expect(apiProblemMeta(error).invalidQuery).toBeUndefined();
    await renderFailing(error);
    expect(screen.getByTestId("rac-retry")).toBeInTheDocument();
    expect(screen.queryByTestId("rac-clear-filters")).toBeNull();
  });
});

describe("createZmApiDataSource marks its own errors", () => {
  test("an invalid_rsql response is marked", async () => {
    const source = zm.createZmApiDataSource<Row>({
      url: "/users/page",
      fetch: problemFetch({ detail: "bad", error_code: "invalid_rsql" }),
    });
    await expect(load(source)).rejects.toMatchObject({
      name: "ApiProblemError",
      invalidQuery: true,
    });
    expect(getDataSourceCapabilities(source)?.forbidDateIn).toBe(true);
  });

  test("an error from a custom parseError is marked and keeps its identity", async () => {
    const custom = Object.assign(new Error("bad"), { errorCode: "invalid_rsql" });
    const source = zm.createZmApiDataSource<Row>({
      url: "/users/page",
      fetch: problemFetch({}),
      parseError: () => custom,
    });
    await expect(load(source)).rejects.toBe(custom);
    expect(custom).toHaveProperty("invalidQuery", true);
  });

  test("other failures are not marked", async () => {
    const source = zm.createZmApiDataSource<Row>({
      url: "/users/page",
      fetch: problemFetch({ detail: "bad", error_code: "forbidden" }),
    });
    const error = await load(source).catch((e: unknown) => e);
    expect((error as ApiProblemError).invalidQuery).toBeUndefined();
  });
});
