import type { QueryPreflight } from "../../internal/queryPreflight";
import { explainQuery } from "./explainQuery";
import { useEffect, useRef } from "react";
import type { DataSourceCapabilities } from "../../core/capabilities";
import { isProductionBuild } from "../../core/env";
import type { QueryNode } from "../../core/query";
import {
  allowedLogicalOperators,
  filterOperators,
  sortCapability,
} from "./filterRules";
import type { AutoColumn, TableQuery } from "./types";

export function useTableInspection<T extends object>(
  ordered: readonly AutoColumn<T>[],
  query: TableQuery,
  rules: DataSourceCapabilities,
  remote: boolean,
  controlled: boolean,
  preflight: QueryPreflight | undefined,
  rejectionCode?: string,
) {
  const ref = useRef<HTMLElement>(null);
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
      if (event.type === "rac:table-explain") {
        detail.result = explainQuery(
          detail.candidate,
          visible,
          rules,
          query.pageSize,
          preflight,
        );
        return;
      }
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
      detail.state = {
        source: remote ? "remote" : "local",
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
        filter: project(query.filter),
        partial: partial || sort.length !== query.sort.length,
        rejectionCode,
      };
    };
    root.addEventListener("rac:table-state", read);
    root.addEventListener("rac:table-explain", read);
    return () => {
      root.removeEventListener("rac:table-state", read);
      root.removeEventListener("rac:table-explain", read);
    };
  });
  return ref;
}
