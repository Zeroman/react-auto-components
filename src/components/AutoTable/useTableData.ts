import { useCallback, useEffect, useRef, useState } from "react";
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

export function useTableData<T extends object>(
  data: readonly T[] | undefined,
  source: DataSource<T> | undefined,
  query: TableQuery,
) {
  const [remote, setRemote] = useState<{ rows: T[]; total: number }>({
    rows: [],
    total: 0,
  });
  const [settledQuery, setSettledQuery] = useState<string | null>(null);
  const [settledSource, setSettledSource] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{
    queryKey: string;
    source: typeof source;
    message: string;
    errorCode?: string;
  } | null>(null);
  const [version, setVersion] = useState(0);
  const queryRef = useRef(query);
  queryRef.current = query;
  const queryKey = serializeQueryKey(query);
  const enabled = !!source;
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    setLoading(true);
    setFailure(null);
    // Preserve Date instances and undefined items instead of JSON round-tripping.
    const snapshot = cloneValue(queryRef.current);
    // The effect re-runs whenever `source` changes, so the closure always
    // holds the source this fetch belongs to (paired with `c` in the cleanup).
    Promise.resolve()
      .then(() => source!(snapshot, { signal: c.signal }))
      .then((result) => {
        if (!c.signal.aborted) {
          setRemote(result);
          setSettledQuery(queryKey);
          // The wrapper stores the source itself; passing `source` directly
          // would make React call it as a state updater.
          setSettledSource(() => source);
        }
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        const meta = apiProblemMeta(e);
        if (meta.errorCode === "invalid_rsql") {
          const base = meta.detail || errorMessage(e);
          setFailure({
            queryKey,
            source,
            message:
              meta.requestId && !base.includes(meta.requestId)
                ? `${base} (request_id: ${meta.requestId})`
                : base,
            errorCode: meta.errorCode,
          });
        } else {
          setFailure({ queryKey, source, message: errorMessage(e) });
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [queryKey, version, enabled, source]);
  return {
    failed:
      !!failure && failure.source === source && failure.queryKey === queryKey,
    resolved:
      data !== undefined ||
      (settledSource === source && settledQuery === queryKey),
    rows: data ?? remote.rows,
    total: data?.length ?? remote.total,
    loading,
    error: failure?.message ?? "",
    errorCode: failure?.errorCode,
    refresh: useCallback(() => setVersion((v) => v + 1), []),
  };
}
