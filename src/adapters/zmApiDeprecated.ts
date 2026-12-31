// Main-entry aliases for the zm_api adapter, which now lives in the ./zm-api
// subpath. Each declaration carries its own @deprecated tag because editors do
// not show one on a plain re-export. Delete this file in the next minor release.
import {
  createZmApiDataSource as create,
  serializeZmApiRsql as serialize,
  type ZmApiDataSourceOptions as DataSourceOptions,
  type ZmApiRsqlFieldType as RsqlFieldType,
  type ZmApiRsqlOptions as RsqlOptions,
} from "./zmApi";

/** @deprecated Import from `@zeroman.yang/react-auto-components/zm-api`. The main-entry export is removed in the next minor release. */
export const createZmApiDataSource = create;

/** @deprecated Import from `@zeroman.yang/react-auto-components/zm-api`. The main-entry export is removed in the next minor release. */
export const serializeZmApiRsql = serialize;

/** @deprecated Import from `@zeroman.yang/react-auto-components/zm-api`. The main-entry export is removed in the next minor release. */
export type ZmApiDataSourceOptions<
  T extends object = Record<string, unknown>,
> = DataSourceOptions<T>;

/** @deprecated Import from `@zeroman.yang/react-auto-components/zm-api`. The main-entry export is removed in the next minor release. */
export type ZmApiRsqlOptions = RsqlOptions;

/** @deprecated Import from `@zeroman.yang/react-auto-components/zm-api`. The main-entry export is removed in the next minor release. */
export type ZmApiRsqlFieldType = RsqlFieldType;
