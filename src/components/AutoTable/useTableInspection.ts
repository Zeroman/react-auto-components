import type { QueryPreflight } from "../../internal/queryPreflight";
import { serializeQueryKey } from "./useTableData";
import { prepareTableProposal } from "./explainQuery";
import { useEffect, useRef } from "react";
import type { DataSourceCapabilities } from "../../core/capabilities";
import { isProductionBuild } from "../../core/env";
import type { QueryNode } from "../../core/query";
import {
  allowedLogicalOperators,
  filterOperators,
  sortCapability,
} from "./filterRules";
import type { AutoColumn, TableQuery, DataSource } from "./types";

// A controlled parent can rebuild objects in another property order. Keep the
// order of conditions and sort priorities, but compare only query contract fields.
function receiptKey({ pageIndex, pageSize, sort, filter }: TableQuery) {
  function normalize(node: QueryNode): QueryNode {
    if (node.kind === "group")
      return {
        kind: node.kind,
        operator: node.operator,
        children: node.children.map(normalize),
      };
    const { kind, field, operator, value, ignoreCase } = node;
    return { kind, field, operator, value, ignoreCase: !!ignoreCase };
  }
  return serializeQueryKey({
    pageIndex,
    pageSize,
    sort: sort.map(({ id, desc }) => ({ id, desc })),
    filter: normalize(filter),
  });
}

export function useTableInspection<T extends object>(
  ordered: readonly AutoColumn<T>[],
  query: TableQuery,
  rules: DataSourceCapabilities,
  {
    source,
    controlled,
    preflight,
    rejectionCode,
    apply,
    status,
  }: {
    source?: DataSource<T>;
    controlled: boolean;
    preflight?: QueryPreflight;
    rejectionCode?: string;
    apply?: (next: TableQuery) => void;
    status: "loading" | "ready" | "error";
  },
) {
  const ref = useRef<HTMLElement>(null);
  const last = useRef<{
    receipt: string;
    key: string;
    source?: DataSource<T>;
  } | null>(null);
  useEffect(() => {
    last.current = null;
  }, [source]);
  useEffect(() => {
    const root = ref.current;
    if (isProductionBuild || !root) return;
    const read = (event: Event) => {
      if (event.target !== root || !("__racPageId" in window)) return;
      const detail = (event as CustomEvent).detail;
      if (!Array.isArray(detail?.keys)) return;
      const keys = new Set(detail.keys);
      const visible = ordered
        .filter((column) => keys.has(column.key))
        .slice(0, 300);
      const fields = new Set<string>(visible.map((column) => column.key));
      let partial = visible.length < ordered.length;
      let remaining = 300;
      // Construct a projection. Never send host objects or filter values to the bridge.
      function project(node: QueryNode, depth = 0): unknown {
        if (remaining-- <= 0 || depth > 32) {
          partial = true;
          return null;
        }
        if (node.kind === "condition") {
          if (!fields.has(node.field)) {
            partial = true;
            return null;
          }
          return {
            kind: node.kind,
            field: node.field,
            operator: node.operator,
            ignoreCase: !!node.ignoreCase,
          };
        }
        const children = [];
        for (const child of node.children) {
          const item = project(child, depth + 1);
          if (item) children.push(item);
          if (remaining < 0) break;
        }
        return { kind: node.kind, operator: node.operator, children };
      }
      const sort = query.sort.filter(({ id }) => fields.has(id)).slice(0, 300);
      const mode = sortCapability(rules);
      const filter = project(query.filter);
      partial ||= sort.length !== query.sort.length;
      if (event.type === "rac:table-verify") {
        const previous = last.current;
        if (
          !previous ||
          previous.receipt !== detail.receipt ||
          previous.source !== source ||
          partial
        ) {
          detail.result = { outcome: "stale" };
          return;
        }
        const key = receiptKey(query);
        detail.result = {
          outcome: key === previous.key ? status : "not-applied",
        };
        return;
      }
      if (
        event.type === "rac:table-explain" ||
        event.type === "rac:table-apply"
      ) {
        const plan = prepareTableProposal(
          detail.candidate,
          visible,
          rules,
          query.pageSize,
          preflight,
        );
        if (!plan.supported) {
          detail.result = plan;
          return;
        }
        if (event.type === "rac:table-explain") {
          detail.result = { supported: true, checked: plan.checked };
          return;
        }
        if (!apply || partial) {
          detail.result = {
            outcome: "blocked",
            fix: "Use an editable table with a fully visible query and close open dialogs.",
          };
          return;
        }
        const receipt = crypto.getRandomValues(new Uint32Array(4)).join("-");
        last.current = { receipt, key: receiptKey(plan.next), source };
        try {
          apply(plan.next);
          detail.result = { outcome: "proposed", receipt };
        } catch {
          // A host callback can throw after partially applying the change.
          detail.result = { outcome: "unknown", receipt };
        }
        return;
      }
      detail.state = {
        source: source ? "remote" : "local",
        controlled,
        capabilities: {
          sort: mode,
          logicalOperators: [...allowedLogicalOperators(rules)],
          preflight: !!preflight,
        },
        columns: visible.map((column) => ({
          key: column.key,
          label: column.label ?? column.key,
          type: column.type ?? "text",
          sortable: mode !== "none" && column.sortable !== false,
          operators:
            column.filterable === false
              ? []
              : [...filterOperators(column, rules)],
        })),
        sort: sort.map(({ id, desc }) => ({ id, desc })),
        filter,
        partial,
        rejectionCode,
      };
    };
    const events = [
      "rac:table-state",
      "rac:table-explain",
      "rac:table-apply",
      "rac:table-verify",
    ];
    for (const name of events) root.addEventListener(name, read);
    return () => {
      for (const name of events) root.removeEventListener(name, read);
    };
  });
  return ref;
}
