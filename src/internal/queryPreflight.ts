import type { DataSource, TableQuery } from "../components/AutoTable/types";
import type { RacError } from "../core/errors";

// Only adapters with side-effect-free serialization opt into automatic checks.
// The symbol is copied by withDataSourceCapabilities along with source methods.
export const queryPreflight = Symbol("queryPreflight");
export type QueryPreflight = (query: TableQuery) => RacError | undefined;

export function getQueryPreflight<T>(
  source?: DataSource<T> & { [queryPreflight]?: QueryPreflight },
): QueryPreflight | undefined {
  return source?.[queryPreflight];
}
