import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DataSource, TableQuery } from "./types";
import { cloneValue, errorMessage } from "../../core/config";
import { apiProblemMeta } from "../../core/errors";

export function serializeQueryKey(query: TableQuery): string {
  return JSON.stringify(
    query,
    function (this: Record<string, unknown>, key, value: unknown) {
      // Date.toJSON runs before the replacer. Read the original from its holder
      // and tag strings too, so user text cannot impersonate a typed value.
      const raw = this[key];
      if (raw instanceof Date) return `date:${raw.getTime()}`;
      if (raw === undefined) return "undefined";
      // JSON otherwise merges the two zeros that Object.is filters distinguish.
      if (Object.is(raw, -0)) return "number:-0";
      if (typeof raw === "number" && !Number.isFinite(raw))
        return `number:${raw}`;
      return typeof value === "string" ? `string:${value}` : value;
    },
  );
}

const emptyRows: never[] = [];

export function useTableData<T extends object>(
  data: readonly T[] | undefined,
  source: DataSource<T> | undefined,
  query: TableQuery,
) {
  const [version, setVersion] = useState(0);
  const queryKey = serializeQueryKey(query);
  // A refresh or A → B → A starts a distinct request, even for an identical key.
  const request = useMemo(
    () => ({ source, queryKey, version }),
    [source, queryKey, version],
  );
  const [settled, setSettled] = useState<{
    request: typeof request;
    rowsSource: typeof source;
    rows: T[];
    total: number;
    failure?: { message: string; errorCode?: string };
  } | null>(null);
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);
  useEffect(() => {
    const load = request.source;
    if (!load) {
      // A local dataset ends the previous remote retention window.
      setSettled(null);
      return;
    }
    const c = new AbortController();
    const snapshot = cloneValue(queryRef.current);
    const run = async () => {
      if (c.signal.aborted) return;
      try {
        const result = await load(snapshot, { signal: c.signal });
        if (c.signal.aborted) return;
        setSettled({
          request,
          rowsSource: load,
          rows: result.rows,
          total: result.total,
        });
      } catch (e) {
        if (c.signal.aborted) return;
        const meta = apiProblemMeta(e);
        const invalid = meta.errorCode === "invalid_rsql";
        const base = (invalid && meta.detail) || errorMessage(e);
        const id = invalid && meta.requestId;
        setSettled((previous) => ({
          request,
          rowsSource: previous?.rowsSource,
          rows: previous?.rows ?? emptyRows,
          total: previous?.total ?? 0,
          failure: {
            message:
              id && !base.includes(id) ? `${base} (request_id: ${id})` : base,
            errorCode: invalid ? meta.errorCode : undefined,
          },
        }));
      }
    };
    void Promise.resolve().then(run);
    return () => c.abort();
  }, [request]);
  // Retain remote rows while fetching, never a previous request's status.
  const loading = !!source && settled?.request !== request;
  const failure =
    source && settled?.request === request ? settled.failure : undefined;
  const status: "loading" | "error" | "ready" = loading
    ? "loading"
    : failure
      ? "error"
      : "ready";
  return {
    status,
    foreignRows: !!source && !!settled && settled.rowsSource !== source,
    rows: data ?? settled?.rows ?? emptyRows,
    total: data?.length ?? settled?.total ?? 0,
    loading,
    error: failure?.message ?? "",
    errorCode: failure?.errorCode,
    refresh: useCallback(() => setVersion((v) => v + 1), []),
  };
}
