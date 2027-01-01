# AutoSearch

[English](../../auto-search.md) | **简体中文** | [繁體中文](../zh-TW/auto-search.md) | [日本語](../ja/auto-search.md) | [한국어](../ko/auto-search.md) | [Español](../es/auto-search.md) | [Français](../fr/auto-search.md) | [Deutsch](../de/auto-search.md) | [Português (Brasil)](../pt-BR/auto-search.md) | [Русский](../ru/auto-search.md)

搜索表单。内部渲染 `AutoForm`，同时给出 `QueryNode` 和原始值。即时输入和提交使用 [AutoForm](auto-form.md) 的字段校验规则；重置直接恢复默认筛选，不运行校验。

字段 tip 与 AutoForm 使用同一机制；AutoSearch 将 `tipComponent` 传给内部表单。

优先级为：单项／字段／列参数 → 所属组件参数 → Provider 的组件默认配置（`config.tabs`、`config.form`、`config.table` 或 `config.menu`）→ 全局 `AutoConfigProvider.config.tipComponent` → 内置 `DefaultTip`。自定义组件接收 `{ content, children, placement }`（`AutoTipProps`），需保留触发元素的事件、ref 和无障碍属性。提示通过内部机制渲染；`DefaultTip` 已导出作为内置浮动兜底实现（通过 portal 显示，支持 Escape 关闭，触发元素位置不变）。

## 用法

```tsx
import { AutoSearch } from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

<AutoSearch
  fields={[
    { name: "name", label: "名称", search: { match: "contains" } },
    {
      name: "period",
      type: "daterange",
      label: "周期",
      search: { match: "between" },
    },
  ]}
  onSearch={(query, values) => load(query, values)}
/>;
```

`type` 为 `daterange` 或 `search.match` 为 `"between"` 时，模型字段必须是两项元组。

## 行为与属性

| 属性                        | 行为                                                                                                                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fields`                    | 与 AutoForm 相同的 `Field<T>`。搜索配置（`match`、`ignoreCase`、`includeNull`、`searchFields`、`more`）通过 `search?: SearchConfig` 子对象传入。`more: true` 的字段在展开「更多」之前隐藏。隐藏字段不进入查询。 |
| `onSearch(query, values)`   | 必填，可返回 `void` 或 `Promise<void>`。**所有触发入口均捕获 throw/reject，保留当前值并显示 `error.message`，失败不会自动重置。** 新输入、重置或外部值变更后，旧搜索的错误不再显示。                            |
| `onChange`                  | 编辑和重置都会触发。即时搜索时，它发生在 `onSearch` 之前。                                                                                                                                                      |
| `mode`                      | 默认 `"instant"`：修改条件时先校验，通过后搜索；提交也校验，重置直接搜索默认值。设置 `"manual"` 可仅在提交或重置时搜索。                                                                                        |
| `value`、`defaultValue`     | 受控和重置规则与 AutoForm 相同。                                                                                                                                                                                |
| `columns`                   | 默认 `3`。                                                                                                                                                                                                      |
| `beforeFields`, `afterFields` | 主网格字段前后的 React 节点，每个直接子元素占一个网格单元。由调用方管理其值，不参与校验、重置或查询生成。 |
| `moreLayout`                | 默认 `"inline"`：标记 `search: { more: true }` 的字段在搜索网格内展开。`"popover"` 将这些字段收进挂在"更多筛选"按钮上的浮动面板，附激活筛选计数徽章与面板内 Search/Reset。                                      |
| `sortTags`                  | 你自己的按钮。`onRemove` 不捕获。                                                                                                                                                                               |
| `classNames`、`styles`      | 插槽样式覆盖：`classNames?: AutoSearchClassNames`（AutoForm 插槽加上 `panel`、`searchButton`、`resetButton`、`moreButton`）与 `styles?: AutoSearchStyles`。                                                     |
| 标签属性                    | 与 AutoForm 相同。传入的布局优先于 provider。                                                                                                                                                                   |
| `searchLabel`、`resetLabel` | 替换内置的操作按钮文本。默认文本通过 `config.t` 国际化。                                                                                                                                                        |

## 查询值

重复执行本地筛选时，可用 `const test = compileQuery(query)` 生成谓词，再调用 `rows.filter(test)`。`in` 和 `notIn` 只构建一次集合，匹配语义与 `matchesQuery` 一致。请保持查询及其值不可变，修改后重新编译。

| `match`      | 值                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 省略         | `daterange` / `datetimerange` 为 `"between"`；其他字段为 `"eq"`，数组为 `"in"`。                                                          |
| `"contains"` | 子串。`ignoreCase: true` 忽略大小写。                                                                                                     |
| `"between"`  | `[from, to]`。缺少一端（`null`、`undefined` 或 `""`）表示单边范围；两端都为空时省略条件。标量会警告 `RAC-FIELD-BETWEEN`，并且匹配不到行。 |
| `ne`, `gt`, `ge`, `lt`, `le` | 不等、大于、大于等于、小于、小于等于。排除空值。 |
| `notIn` | 排除列表中的值和空值。 |
| `isNotNull` | 匹配非 null 且非 undefined 的值，忽略输入。 |
| `"isNull"`   | 匹配 null 或 undefined。输入的值被忽略。                                                                                                  |
| 空值         | `undefined`、`null`、`""` 和空数组会被省略，`"isNull"` 和 `"isNotNull"` 除外。                                                                             |

`includeNull: true` 会再 OR 一个 `isNull`。`searchFields` 把同一次比较 OR 到这些行字段上，而不是只用 `name`。这些选项位于 `field.search = { match, ignoreCase, includeNull, searchFields, more }`；旧的顶层写法已在 0.2.0 移除。

使用 `moreLayout="popover"` 时，主表单和高级字段按同一份待提交值校验，弹层关闭时也校验高级字段，并在搜索操作旁显示错误。任一已挂载表单仍有上传时不能搜索，`disabled` 同样作用于弹层。收起的 `"inline"` 高级字段不参与校验和查询。

即时校验包含可见、有权限、未禁用字段的 `required` 和同步／异步 `rules`；只有最新且通过校验的输入才会发出查询。已经发出的请求不会自动取消，调用方仍负责结果顺序或取消请求。

重置会清除字段错误和搜索错误，恢复 `defaultValue`，跳过校验并且只搜索一次。这样即使必填字段变空，也能清除筛选。弹层重置只恢复高级字段，保留主字段；两种模式下，每次重置都只触发一次 `onChange` 和一次搜索。重置搜索失败时显示错误，并保留已恢复的值。通用 `serializeRsql(query)` 保留标准 RSQL 行为（`=like=` / `=ilike=`、允许 `/^[\w.]+$/` 字段名、支持单边区间、格式错误的 `between` 抛 `RAC-QUERY-BETWEEN`）。普通 `in` AST 数组保留 null／空字符串选项。`zm_api` 方言已隔离到下文中的 `serializeZmApiRsql`。

## 通用 HTTP、REST 与 JSON 数据源

所有内置远程适配器都基于 `createHttpDataSource<T>`，并共用公开的查询能力声明（`DataSourceCapabilities`、`withDataSourceCapabilities`、`getDataSourceCapabilities`）：

- `DataSourceCapabilities`（`{ operators?, logicalOperators?, forbidDateIn?, sort?: "none" | "single" | "multi" }`）：声明数据源支持的筛选操作符、逻辑分组和排序模式，使 `AutoTable` 联动适配设置里的筛选／排序编辑器、表头排序与列头筛选，避免用户创建不支持的条件。自定义数据源可通过 `withDataSourceCapabilities(source, capabilities)`（不修改原函数引用）或 `createHttpDataSource({ ..., capabilities })` 声明能力，并通过 `getDataSourceCapabilities(source)` 读取。
- `createHttpDataSource<T>({ buildRequest, parseResponse?, parseError?, headers?, signal?, fetch?, mapRow?, capabilities? })`：底层传输构建器。合并请求头（默认 `Accept: application/json` < `headers` < `request.headers`，`headers` 支持同步/异步工厂函数），组合表格 `AbortSignal` 与可选 `signal` / `request.signal`，非 2xx 响应走 `parseError`（默认 `parseApiProblem`），响应 JSON 或结构非法时抛 `RAC-HTTP-RESPONSE`。
- `createRestDataSource<T>({ url, pagination?, sort?, fieldMap?, allowedFields?, filter?, params?, headers?, signal?, fetch?, response?, parseError?, capabilities? })`：基于 `createHttpDataSource` 的 GET REST 适配器。支持 `pagination: { pageParam, pageSizeParam, base: 0 | 1 }`（默认 `page`/`pageSize`、`base: 1`，也可设 `false`）、`sort` 格式（`"colon"`、`"space"`、`"prefix"`、`"repeat"`、`"pair"`、自定义 `serialize` 或 `false`）、`response: { rowsPath, totalPath, mapRow }` 点路径映射，以及可选 `filter.operatorSuffix`、`filter.arrayFormat`（`"reject" | "csv" | "repeat"`）与 `filter.serialize`。创建时即拒绝启用的内置参数重名（`pageParam`、`pageSizeParam`、`sort.param`、`sort.orderParam`），防止静默覆盖并抛 `RAC-QUERY-UNSUPPORTED`（空名或含空白字符抛 `RAC-QUERY-FIELD`）。同时自动根据 `filter` 和 `sort` 推导 `DataSourceCapabilities`（默认 REST 声明 `operators: ["eq"]`、`logicalOperators: ["and"]`、`sort: "multi"`；`sort: false` 推导 `"none"`；`sort: { format: "pair" }` 推导 `"single"`；配置 `filter.serialize` 时不额外限制操作符和逻辑组，可用 `capabilities` 覆盖）。扁平 GET 参数无法无歧义表达的条件——多项或空 `or` 分组（含嵌套空 `or`，同时保留空 `and`）、重复参数键、与静态／保留参数冲突、未配置的操作符、`null` 比较、`ignoreCase: true`、空 `in`/`notIn`、`sort: false` 时仍带排序或 `format: "pair"` 多字段排序——都会直接抛 `RAC-QUERY-UNSUPPORTED` 并附带 Fix，不会静默放宽。
- 调用 REST 数据源的 `source.explain(query)` 可在提交前检查完整的 `TableQuery`。返回 `{ supported: true }` 或 `{ supported: false, error }`，其中 `error` 是首个 `RacError`。预检不读取请求头、不调用 fetch，也不验证服务端行为。自定义序列化函数会执行，请保持其无副作用；其他异常会继续抛出。
- `createJsonDataSource<T>({ url, method?, buildBody?, pageBase?, fieldMap?, allowedFields?, body?, params?, headers?, signal?, fetch?, response?, parseError?, capabilities? })`：JSON POST 适配器（默认 `POST`，未覆盖时设置 `Content-Type: application/json`），直接发送完整 `{ pageIndex, pageSize, sort, filter }` 查询 AST（含嵌套 `and`/`or`、`in`/`notIn`、`between`、`isNull`/`isNotNull` 及显式 `null` 值），不做扁平化或放宽。在 `JSON.stringify` 前会不修改原 AST 地规范化查询树：剔除 `in`/`notIn` 中的 `undefined` 项与稀疏数组空洞（避免变成 `null`），保留显式 `null`，省略 `undefined` 标量条件和两端全空的 `between`，将单边开放的 `between` 边界（`""`/`undefined`/`null`）统一为 `null`，非法 `between` 形状抛 `RAC-QUERY-BETWEEN`，非有限数（`NaN`/`Infinity`）、非法 `Date` 及非标量值抛 `RAC-QUERY-VALUE`。

```ts
import {
  createRestDataSource,
  createJsonDataSource,
} from "@zeroman.yang/react-auto-components";

const restUsers = createRestDataSource<User>({
  url: "/api/users",
  pagination: { pageParam: "page", pageSizeParam: "limit", base: 0 },
  sort: { param: "sort", format: "prefix" },
  fieldMap: { userName: "user_name" },
  response: { rowsPath: "data.items", totalPath: "meta.total" },
});

const searchOrders = createJsonDataSource<Order>({
  url: "/api/orders/search",
  fieldMap: { customer: "customer_name" },
  response: { rowsPath: "data.rows", totalPath: "data.total" },
});
```

## RSQL 序列化与 zm_api

`serializeRsql(query)` 保持为通用 RSQL 序列化器（`=like=` / `=ilike=`、`/^[\w.]+$/` 标识符）。`zm_api` 方言隔离在 `serializeZmApiRsql(query, options?)` 中（`==`、`!=`、`=gt=`、`=ge=`、`=lt=`、`=le=`、`=in=`、`=out=`），本身不发 HTTP 请求。当表单控件产生的 JavaScript 值类型与服务端列类型不一致时（例如 float 控件产出字符串），请传入字段元数据：

`zm_api` 适配器是独立入口 `@zeroman.yang/react-auto-components/zm-api`。从主入口导入目前仍可用，但已弃用，下一个次版本移除。

```ts
import {
  serializeZmApiRsql,
  createZmApiDataSource,
} from "@zeroman.yang/react-auto-components/zm-api";

const rsql = serializeZmApiRsql(query, {
  fieldMap: { keyword: "name" },              // 前端字段 -> 服务端列名
  fieldTypes: { keyword: "string", id: "integer" },
  allowedFields: ["name", "id"],              // 服务端列名
});
```

| 操作符／选项 | 序列化后的 RSQL 与行为 |
| ------------ | ---------------------- |
| `eq`、`ne` | `field==value` / `field!=value`。绝不把 `0` 或 `false` 当成空值。负数加引号（`id!="-5"`），因为裸 `-5` 无法通过 zm_api 解析。`null` 输出 `==null` / `!=null`；直接传入 `eq` 值 `""` 输出 `field==""`。`undefined` 省略。 |
| `contains` | `field=="%text%"`；`ignoreCase: true` 时为 `field=="~text~"`（服务端 ILIKE）。仅用于字符串列。`zm_api` 靠引号内 `==`/`!=` 值中的 `%`/`~` 触发 LIKE/ILIKE，不支持 `=like=`/`=ilike=`。 |
| `in`、`notIn` | `field=in=(...)` / `field=out=(...)`，按每个元素类型（或 `fieldTypes`）序列化。空数组返回 `""`（被省略）。null 项绝不放进 `IN`；`in` 传 `[null, "a"]` 生成 `(field=in=("a"),field==null)`，`notIn` 则把 `=out=` 与 `!=null` 组合。 |
| `gt`、`ge`、`lt`、`le` | `field=gt=value` 等；`null` 和 `""` 边界被省略。 |
| `between` | 两项 `[from, to]`；为 `null`/`""` 的一端留空，两端全空返回 `""`，形状错误抛 `RAC-QUERY-BETWEEN`。两端使用闭区间 `ge`/`le`；若日历 `daterange` 查询 datetime 列，建议显式使用 `ge` 当天零点、`lt` 次日零点的半开区间。 |
| `isNull`、`isNotNull` | `field==null` 和 `field!=null`，忽略输入值。 |
| `fieldMap`、`fieldTypes`、`allowedFields` | `fieldMap` 把查询字段键映射到服务端列名；`allowedFields`（映射后的服务端列名）拒绝未知／虚拟／不可查询字段并抛 `RAC-QUERY-FIELD`。`fieldTypes` 支持 `"string"`、`"integer"`、`"number"`、`"boolean"`、`"date"`、`"datetime"`，值不合法时抛 `RAC-QUERY-VALUE`（包括把 `Date` 传给 `"string"`、`"integer"`、`"number"` 或 `"boolean"`，以及不存在的真实日历日期／时间，如平年 `"2026-02-29"`、世纪平年 `"1900-02-29"` 会被拒绝，闰年 `"2024-02-29"` 与 `"2000-02-29"` 合法）。 |
| 字段标识符 | 序列化后的服务端字段名必须匹配 `/^[A-Za-z][A-Za-z0-9_]*$/`（不含点号、不以数字开头）。`zm_api` 会把 camelCase 归一化为 snake_case 并解析内建自动字段别名，但不支持关系点路径。 |

服务端限制注意：

- `zm_api` 会把引号字符串内任何 `%` 或 `~` 当作 LIKE/ILIKE 标记，也不接受裸负数标量——负数请交给 `serializeZmApiRsql` 序列化，不要手工拼字符串。
- 在 `zm_api` 中，`==`/`!=` 里 `%` 优先级高于 `~`，因此对已包含 `%` 的文本使用 `contains` + `ignoreCase: true` 会退化为大小写敏感的 `LIKE` 并把 `~` 当作字面量。另外 `zm_api` 的 `rsql_format_str` 会无差别改写引号字符串内的 `<`、`>`、`>=`、`<=`、` = `、` like `、` notLike `、` in `、` notIn ` 等子串。
- 当前 `zm_api` 在进入 `in`/`out` 分支前就把整个值列表传给 `to_datetime`/`to_date`，会把日期/时间 `IN` 数组变成 `[NULL]`。`serializeZmApiRsql` 会对 `fieldTypes` 为 `"date"`/`"datetime"`（以及未指定类型但含 `Date` 对象）且含非 null 项的 `in`/`notIn` 抛 `RAC-QUERY-VALUE`。在 `AutoTable` 中，日期/时间 `in`/`notIn` 限制（`FilterEditor` 隐藏、`ColumnFilter` 改用单选 `eq`）**仅**对 `createZmApiDataSource` 生效；本地 `data` 表、`createRestDataSource`、`createJsonDataSource` 及其他自定义源均保留完整的日期/时间 `in`/`notIn` 能力。
- `zm_api` 的 `ast.literal_eval` 回退在混有未加引号布尔值与引号字符串时会按 `,` 粗暴切分并保留外层引号，因此 `serializeZmApiRsql` 在未通过 `fieldTypes` 统一类型时会对该类混合 `in`/`notIn` 抛 `RAC-QUERY-VALUE`。
- 空 `in`/`notIn` 数组序列化为 `""`（被省略，服务端匹配全部行），而本地 `matchesQuery` 对 `in: []` 返回 `false`、对 `notIn: []` 排除 `null`。
- `matchesQuery` 在本地比较时会按 `ignoreCase` 折叠大小写，但 `zm_api` 只能通过带 `~` 的模式走 ILIKE；`serializeZmApiRsql` 在 `contains` 上使用 `ignoreCase`。
- 表单草稿界面可在序列化前用 `compactQuery(query)` 去掉 `""`/`undefined` 空条件；`AutoTable` 点击确定时会自动调用（同时作用于 FilterEditor 草稿与高级 JSON 编辑器）。

### 现成的 `zm_api` dataSource

`createZmApiDataSource(options)` 基于 `createHttpDataSource` 构建，为 `auto_curd` 接口生成 `AutoTable` 的 `dataSource`：

```tsx
import { createZmApiDataSource } from "@zeroman.yang/react-auto-components/zm-api";

const loadUsers = createZmApiDataSource<User>({
  url: "/users/page", // 或使用 mode: "list" 搭配 url: "/users"
  fieldMap: { keyword: "name" },
  fieldTypes: { keyword: "string", age: "integer" },
  allowedFields: ["name", "age", "created_at"],
});

// <AutoTable dataSource={loadUsers} ... />
```

它使用 `GET` 和 `URLSearchParams` 发送请求（引号与 `%` 只做一次 URL 编码，由客户端正常解码一次即可），保留 `#hash` 片段并先合并已有查询参数，再写入 `params` 与内置参数；当 `rsql` 或 `sort` 为空时会显式删除残留参数（并在 page 模式删除 `limit`、list 模式删除 `page_num`/`page_size`），避免基础 URL 或静态 `params` 中的旧参数泄漏。分页模式发送 `page_num`（由 `pageIndex` 转成从 1 开始的页码）和 `page_size`，list 模式发送 `limit`（因 `zm_api` 的 list 接口无 `page_num`/`offset`/`total`，请搭配 `pagination={false}` 使用）。`sort` 单独发送（`created_at desc` 多项用 `;` 连接，列名经过 `fieldMap` 映射——因 `zm_api` 在 RSQL 中用 `get_lower_case_name`、在 `sort` 中用 `camel_to_underline`，建议 camelCase 字段显式映射到精确的 `snake_case` 列名）。支持额外的静态 `params`、自定义 `fetch`、静态或异步 `headers`、`signal`、`parseError` 和 `mapRow`。

非 2xx 响应默认通过 `parseApiProblem(response)` 解析并拒绝为 `ApiProblemError`（含 `status`、`errorCode`、`requestId`、`detail`、`retryable`，`message` 中带有 `request_id`）。`AutoTable` 和 `AutoSearch` 会捕获失败并显示错误消息。带 `invalidQuery: true` 的错误表示服务端拒绝了筛选或排序条件。此时 `AutoTable` 显示 `detail` 与 `request_id`，并提供**清除筛选**按钮（同时清空排序），而不是无效的 Retry；不会匹配 `detail` 的具体措辞。`createZmApiDataSource` 会这样标记 `invalid_rsql` 响应。自定义传输层请在非 2xx 响应时抛出 `await parseApiProblem(response)`，并对表示查询被拒绝的错误设置 `invalidQuery: true`，例如 `new ApiProblemError({ status, detail, invalidQuery: true })`。`errorCode: "invalid_rsql"` 的错误目前仍视为已标记，该兼容行为已弃用，下一个次版本移除。普通 problem 对象抛出时也会显示其 `detail` 与 `request_id`。

## 前置条件

入口引入一次 `style.css`（开发模式 `RAC-CSS-MISSING`）。`AutoConfigProvider` 可选，只提供布局、翻译和权限。
