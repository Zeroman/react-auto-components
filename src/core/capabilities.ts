import type { MatchOperator } from "./types";

/** Logical group operators supported in a `QueryNode` group. */
export type LogicalOperator = "and" | "or";

/** Sorting capability exposed by a `DataSource`. */
export type SortCapability = "none" | "single" | "multi";

/**
 * Declares the query capabilities supported by a `DataSource`.
 * Built-in adapters (`createRestDataSource`, `createZmApiDataSource`) attach
 * capabilities automatically; custom sources can declare theirs via
 * `withDataSourceCapabilities` or `createHttpDataSource({ capabilities })`.
 */
export interface DataSourceCapabilities {
  /**
   * Filter operators supported by the data source.
   * Omit to allow all `MatchOperator` values (still subject to column type rules).
   */
  operators?: readonly MatchOperator[];
  /**
   * Logical group operators supported by the data source (`"and"` / `"or"`).
   * Omit to allow both `"and"` and `"or"`.
   */
  logicalOperators?: readonly LogicalOperator[];
  /**
   * Disallow `in` / `notIn` on `date` / `datetime` columns (enabled by `createZmApiDataSource`).
   */
  forbidDateIn?: boolean;
  /**
   * Sorting capability:
   * - `"multi"` (default): single and multi-column sorting
   * - `"single"`: at most one active sort column (e.g. REST `sort.format: "pair"`)
   * - `"none"`: sorting disabled (e.g. REST `sort: false`)
   */
  sort?: SortCapability;
}

const capabilityRegistry = new WeakMap<
  object,
  Readonly<DataSourceCapabilities>
>();

function freezeCapabilities(
  capabilities: DataSourceCapabilities,
): Readonly<DataSourceCapabilities> {
  return Object.freeze({
    ...(capabilities.operators !== undefined
      ? { operators: Object.freeze([...new Set(capabilities.operators)]) }
      : {}),
    ...(capabilities.logicalOperators !== undefined
      ? {
          logicalOperators: Object.freeze([
            ...new Set(capabilities.logicalOperators),
          ]),
        }
      : {}),
    ...(capabilities.forbidDateIn !== undefined
      ? { forbidDateIn: capabilities.forbidDateIn }
      : {}),
    ...(capabilities.sort !== undefined ? { sort: capabilities.sort } : {}),
  });
}

/**
 * Return a `DataSource` decorated with query capability metadata so `AutoTable`
 * adapts its filter editor, header filters, and sorting UI to match what the
 * source supports. Does not mutate the original function reference.
 */
export function withDataSourceCapabilities<
  F extends (...args: any[]) => any,
>(source: F, capabilities: DataSourceCapabilities): F {
  // Preserve enumerable source methods such as REST request preflight.
  const wrapped = Object.assign(
    (...args: Parameters<F>) => source(...args),
    source,
  );
  capabilityRegistry.set(wrapped, freezeCapabilities(capabilities));
  return wrapped;
}

/** Read the query capabilities attached to a `DataSource`, if any. */
export function getDataSourceCapabilities(
  source: unknown,
): Readonly<DataSourceCapabilities> | undefined {
  if (typeof source !== "function") return undefined;
  return capabilityRegistry.get(source);
}
