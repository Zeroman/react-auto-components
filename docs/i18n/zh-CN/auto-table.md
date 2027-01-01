# AutoTable

[English](../../auto-table.md) | **简体中文** | [繁體中文](../zh-TW/auto-table.md) | [日本語](../ja/auto-table.md) | [한국어](../ko/auto-table.md) | [Español](../es/auto-table.md) | [Français](../fr/auto-table.md) | [Deutsch](../de/auto-table.md) | [Português (Brasil)](../pt-BR/auto-table.md) | [Русский](../ru/auto-table.md)

本地或远程数据的表格，带排序、筛选、选择、可选虚拟滚动，以及增删改弹窗。搜索字段遵循 [AutoSearch](auto-search.md)。新增和编辑弹窗遵循 [AutoDialog](auto-dialog.md) 与 [AutoForm](auto-form.md)。

`data`、`dataSource`、`source` 只能提供一个；同时传递是类型错误。

列可设置 `tip: ReactNode`，通过列头旁的提示按钮显示。表格将 `tipComponent` 传给列提示、搜索字段和新增／编辑弹窗；`searchLayout.tipComponent` 可覆盖搜索提示。`searchLayout.moreLayout` 决定"更多筛选"字段的呈现——表格默认 `"popover"`。表格内部统一按表格参数 → `config.table.tipComponent` → 全局 `config.tipComponent` → `DefaultTip` 回退；内部搜索／编辑表单不再回退到 `config.form.tipComponent`。独立的 AutoSearch／AutoDialog 仍使用 form 默认配置。

优先级为：单项／字段／列参数 → 所属组件参数 → Provider 的组件默认配置（`config.tabs`、`config.form`、`config.table` 或 `config.menu`）→ 全局 `AutoConfigProvider.config.tipComponent` → 内置 `DefaultTip`。自定义组件接收 `{ content, children, placement }`（`AutoTipProps`），需保留触发元素的事件、ref 和无障碍属性。提示通过内部机制渲染；`DefaultTip` 已导出作为内置浮动兜底实现（通过 portal 显示，支持 Escape 关闭，触发元素位置不变）。

可用 `classNames` 追加类名，用 `styles` 传入各部位的 React 行内样式。可用键为 `root`, `toolbar`, `scroll`, `header`, `row`, `cell`。

`header` 对应 thead，`cell` 对应正文单元格的内容容器。可设置 `--auto-table-header-bg` 和 `--auto-table-cell-padding`。默认沿用固定列宽。启用 `columnSizing="content"` 后按当前渲染的表头和单元格测量最小宽度与单行宽度，并在可用空间内分配列宽。空间不足时在表内横向滚动。拖动保存的宽度优先于列的 `width`，二者都优先于自动测量。金额和编号可设 `nowrap: true`，并用 `minWidth` 设置下限。虚拟滚动只测量已挂载行，切换窗口时列宽可能变化。

使用外部分页时，传给 `data` 的一页数据只能在该页内排序。需要全局排序时交给服务端，或设置 `sortable: false` 显示静态标题。设置 `pagination={false}` 后可用 `recordCount={false}` 隐藏计数，或传入自定义总数文案。`onRowClick(row, event)` 跳过链接、按钮、表单控件、标签、可编辑内容、嵌套表格、带有 `switch` 等交互式 ARIA 角色的控件，以及取消默认行为的事件。自定义交互区域可加 `data-rac-no-row-click`。为键盘用户保留显式链接或按钮。

## 用法

```tsx
import { AutoTable } from "@zeroman.yang/react-auto-components";
import { exportXlsx } from "@zeroman.yang/react-auto-components/xlsx";
import "@zeroman.yang/react-auto-components/style.css";

<AutoTable
  id="orders"
  rowKey="id"
  title="订单列表"
  headerExtra={<span className="auto-muted">实时同步</span>}
  data={rows}
  columns={[{ key: "id", label: "编号" }]}
  actions={<button type="button">导入</button>}
  batchActions={(selected) => (
    <button type="button" onClick={() => archive(selected)}>
      归档所选 ({selected.length})
    </button>
  )}
  onAdd={(values) => createOrder(values)}
  onDelete={(selected) => deleteOrders(selected)}
  exportXlsx={exportXlsx}
/>;
```

排序标签仅在多列排序（至少两个排序字段）时显示，默认与标题同行（`sortTagsLayout="inline"`）。设置 `sortTagsLayout="separate"` 可让标签在标题工具栏下方独占一行。没有排序条件或仅单列排序时，两种布局都不会为标签预留空间；已排序的列表头会高亮显示方向标志。

本地表格按原始值排序。升序时，数字、布尔值（`false` 为 0，`true` 为 1）和 `Date`（毫秒时间戳）按数值排列，其次是文本，最后是 `null`、`NaN` 和无效日期。文本使用固定的英文自然排序，忽略大小写、区分重音，`item2` 排在 `item10` 之前。日期字符串按文本处理。并列时依次比较后续排序列，仍相同时保持输入顺序。可用列的 `sort(a, b)` 自定义比较规则。远程表格保留服务端行序。

`exportXlsx` 来自 `@zeroman.yang/react-auto-components/xlsx`，不是主入口。`exceljs` 是可选依赖，缺失时为 `RAC-XLSX-DEP`。

## JSON 驱动的表格（零函数属性）

把这一节当作 返回 JSON 的服务的接入模板：宿主一次性注册可执行行为，表格描述只包含 JSON。下面的端点只是示例宿主 API，不是库内置端点。

把这份描述保存为 `orders.table.json`：

```json
{
  "id": "orders",
  "rowKey": "id",
  "source": "orders.list",
  "pageSize": 10,
  "columns": [
    { "key": "id", "label": "Id" },
    { "key": "customer", "label": "Customer" },
    { "key": "paid", "label": "Paid", "component": "paid-label" }
  ],
  "searchFields": [
    {
      "name": "customer",
      "label": "Customer",
      "type": "input",
      "search": { "match": "contains" }
    }
  ],
  "rowActions": [
    { "id": "inspect", "label": "Inspect order", "action": "orders.inspect" }
  ]
}
```

在 React 宿主里注册这些键，然后把描述原样传入：

```tsx
import {
  AutoConfigProvider,
  AutoTable,
  type AutoServices,
  type AutoTableProps,
} from "@zeroman.yang/react-auto-components";
import descriptionJson from "./orders.table.json";
import "@zeroman.yang/react-auto-components/style.css";

type Order = { id: string; customer: string; paid: boolean };
const description = descriptionJson as AutoTableProps<Order>;

const config = {
  namespace: "orders-app",
  sources: {
    "orders.list": async (query, { signal }) => {
      const response = await fetch("/api/orders/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
        signal,
      });
      if (!response.ok)
        throw new Error(`Load orders failed: ${response.status}`);
      return (await response.json()) as { rows: Order[]; total: number };
    },
  },
  columns: {
    "paid-label": { format: (value) => (value ? "Paid" : "Unpaid") },
  },
  rowActions: {
    "orders.inspect": (row) => {
      window.alert(`Order ${(row as Order).id}`);
    },
  },
} satisfies Partial<AutoServices>;

export default function OrdersPage() {
  return (
    <AutoConfigProvider config={config}>
      <AutoTable<Order> {...description} />
    </AutoConfigProvider>
  );
}
```

宿主端点收到 `{ pageIndex, pageSize, sort, filter }`（`pageIndex` 从零开始；`filter` 是[查询 AST](auto-search.md)）。它必须先做筛选与排序再分页，并返回例如 `{ "rows": [{ "id": "o-1", "customer": "Ada", "paid": true }], "total": 1 }`。`total` 是筛选后的总数。搜索或翻页会再次调用注册的 source；请求被拒绝时表格会显示错误并带重试。右键行可选择 **Inspect order**。

所有函数都在 `config` 中；表格描述里不出现任何函数。`source`、列 `component` 与行 `action` 指向宿主注册。自定义表单/搜索组件同样可以用 `Field.component` 搭配 `config.fields`。这些注册表并不取代内置的 CRUD 回调（`onAdd`、`onEdit`、`onDelete`）；自定义工作流请使用注册的行操作。上文中的类型断言描述的是约定好的数据契约，不是运行时校验：请在宿主边界对外部提供的描述与响应做校验。

AI/浏览器验证下的隔离渲染，见[确定性测试配方](../../llms.txt#deterministic-testing)。

## 行为与属性

| 属性                            | 行为                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                            | 必填。设置键是 `${namespace}:table:${id}`。空 id 警告 `RAC-TABLE-ID`。                                                                                                                                                                                                                                                                                                 |
| `rowKey`                        | 字段名或 `(row) => string`。已加载的行里必须唯一。缺失或重复警告 `RAC-TABLE-ROWID`。选择、展开和 `scrollToRow` 都用它。                                                                                                                                                                                                                                                |
| `data`                          | 本地行。筛选和分页在浏览器里完成。                                                                                                                                                                                                                                                                                                                                     |
| `dataSource(query, { signal })` | 远程分页。**reject：显示错误消息。普通错误附带重试按钮；带 `invalidQuery: true` 的错误会显示 `detail` 和 `request_id`，并提供「清除筛选」而不是盲目重试（`error_code: "invalid_rsql"` 仍然生效，已弃用）。abort 被忽略。** 返回 `{ rows, total }`，`total` 是筛选后的总条数，不是本页长度。                                                                                                                                                                                                                                              |
| `columns`                       | 省略时用第一行的键，跳过 `_auto_*`。列的 `type` 只影响格式化，不是表单控件。列属性 `formField?: Partial<Field<T>>                                                                                                                                                                                                                                                      | false` 可自定义或在新增/编辑弹窗中跳过该字段。 |
| `pageSize`                      | 默认 `10`。`pagination` 默认 `true`。                                                                                                                                                                                                                                                                                                                                  |
| `height`                        | 默认 `440` 像素。`"auto"` 填满已经有高度的父元素。                                                                                                                                                                                                                                                                                                                     |
| `virtual`                       | 可选。用 TanStack Virtual 测量行高。                                                                                                                                                                                                                                                                                                                                   |
| `query`、`onQueryChange`        | 受控查询：设置 `query` 后页码、排序和筛选完全由其拥有，已保存方案不会覆盖它。表头点击与设置应用会通过 `onQueryChange` 提议新查询，表格仅渲染被采纳的更新。省略则页码、排序和筛选留在表格内（排序和筛选也跟随已保存的方案）。                                                                                                                                                             |
| `searchFields`                  | 渲染 `AutoSearch`。它的 `onSearch` 更新表格筛选。记录数显示在分页栏。                                                                                                                                                                                                                                                                                                  |
| `searchInline`                  | 默认 `false`。为 `true` 时工具栏成为单行：搜索字段在前、操作与工具在右，标题省略（记录数仍在分页栏）。`false` 保持搜索面板位于工具栏上方独立成块、与标题同行。                                                                                                                                                                                                         |
| `formFields`                    | 新增/编辑弹窗的 schema。省略时，从 `columns` 自动推导表单字段。列设置 `formField: false` 可排除该列；设置 `formField: { ... }` 可覆盖字段属性（如 `type`、`options`、`rules`）。带 `options` 的列映射为 `select`，`date` / `datetime` / `percentage` / `progress` 映射为对应表单控件，`number` 映射为 `integer`。                                                      |
| `onAdd`、`onEdit`、`onDelete`   | 校验通过后由弹窗调用。**reject 或 throw：弹窗保持打开并显示 `error.message`。除非你的处理函数已经改了数据，否则行不会变。**                                                                                                                                                                                                                                            |
| `rowActions`                    | 行右键菜单操作集合。`onClick` 拒绝会被捕获，并在状态行显示约 2.5 秒；行不会被移除。 行菜单动作缺少 `onClick`，且 `action` 不是已注册的 `config.rowActions` 键时，选择该动作会在状态行显示 `RAC-ROW-ACTION`。提供 `onClick` 或注册对应的 `action`；两者都有时 `onClick` 优先。动作项支持 `icon` 图标、`danger` 危险警示色、`separator` 分隔线、`disabled` 及 `hidden`。 |
| `component`                     | 列的 `component` 未在 `AutoConfigProvider` 的 `config.columns` 中注册时，开发模式警告 `RAC-COLUMN-COMPONENT`，单元格使用默认格式。注册该键，或在列上提供 `render`、`format`、`sort`；列上的函数优先。                                                                                                                                                                  |
| `source`                        | `source` 是 `AutoConfigProvider` 的 `config.sources` 中的数据源键。未知键会显示 `RAC-TABLE-SOURCE` 和重试按钮。注册该键，或改用 `data` / `dataSource`；三者只能提供一个。                                                                                                                                                                                              |
| `exportXlsx`                    | 只有 xlsx 需要。缺少适配器抛 `RAC-TABLE-XLSX`，状态行显示翻译后的适配器文案。CSV 和 JSON 是内置的。                                                                                                                                                                                                                                                                    |
| `versions`                      | 提高 layout、sort、filter 或 export 的版本号，丢掉对应的已存方案。                                                                                                                                                                                                                                                                                                     |
| `summaryValues`                 | 筛选结果的服务端合计，按列键索引。                                                                                                                                                                                                                                                                                                                                     |
| `actions`                       | 顶部右侧系统工具前的业务操作按钮区域。旧的 `toolbar` 属性渲染在同一位置，已弃用，下一个次版本移除。                                                                                                                                                                                                                                                                                                                                 |
| `batchActions`                  | `(selectedRows: T[]) => ReactNode`。选中行时在动态选择条中展示的批量操作。`onDelete` 也会在此渲染“删除所选”按钮。                                                                                                                                                                                                                                                      |
| `headerExtra`                   | 顶部左侧标题和记录数旁的扩展内容。                                                                                                                                                                                                                                                                                                                                     |
| `reorderableColumns`            | 默认 `true`。允许直接拖拽表头调整列顺序。列上可设置 `reorderable: false` 单独禁用拖拽。调整后的顺序自动持久化到布局设置中。                                                                                                                                                                                                                                            |
| `selection`                     | 默认 `true`。纯展示表格设为 `false`：不渲染选择单元格、不暴露选择状态或批量选择条，固定列偏移会自动调整。 |
| `resizableColumns`              | 默认 `true`。设为 `false` 时不渲染任何列宽调整手柄。 |
| `persistence`                   | 默认 `true`。设为 `false` 时布局、排序和筛选交互仍在内存中工作，但不读取或写入 `config.storage` 与 `config.settings`。 |
| `config.table.toolbarActions` | 可在 Provider 中设置默认值，如 `{ json: false }`。单表对象按键覆盖，单表 `true` 显示全部内置按钮，`false` 隐藏全部。仅单表支持 `extra`。 |
| `scrollRef` | 指向滚动容器 div 的 React 引用。可用回调引用监听宽度变化，并在分离时清理监听。 |
| `searchLayout.beforeFields`, `searchLayout.afterFields` | 在主搜索网格的开头和末尾放置自定义控件。这些控件不参与查询生成。 |
| `toolbarActions`                | 刷新、设置、导出和 JSON。默认均在紧凑图标模式下展示（`mode: "icon"`）。可配置 `mode: "text"` 或 `"both"`。`false` 隐藏这四个按钮。未设置的键继承 Provider 配置。`extra` 追加自定义工具。`handle.refresh()` 和 `handle.export()` 仍然可用。                                                                                                                            |

### 数据源稳定性与原地换源

切换数据源（`source` 或 `dataSource` 变化）时，`AutoTable` 采用**原地发起新请求**，而非卸载或重建组件：

- **行保留（SWR 平滑过渡）**：请求在途期间保留上一份数据行，同时呈现顶部进度条动画与 `aria-busy="true"` 变暗加载态，杜绝白屏与布局抖动；
- **旧行操作**：保留的行来自另一个加载函数时，表格会禁用内置的行选择、全选、编辑、删除和行菜单。新源加载失败后仍保持禁用，直到新数据到达。自定义单元格中的按钮由宿主管理。
- **弹窗与权限**：换源（包括同名注册源替换加载函数）会关闭新增、编辑和删除弹窗。移除对应回调也会关闭弹窗。可访问的表单字段名集合变化时，新增和编辑弹窗关闭。旧操作完成后不会刷新新表或清除新选择。已提交的写入仍由宿主处理。需要隔离已保存的新增草稿或设置时，请为不同数据集使用不同的表格 `id`。
- **请求状态**：刷新或重新切回同一个远程源时，表格与 DevTools 都等待当前请求完成。旧请求的成功或失败不会覆盖新结果。切换到本地 `data` 会立即结束加载、清除旧错误和远程行缓存。随后切回远程时，不再显示切换前的缓存行。
- **页码归零**：`pageIndex` 自动重置为 `0`，避免上一源页码在新源中产生越界空页；
- **清理选中**：上一数据源的选中项集合自动清空；
- **空态就绪**：只有当新源的响应实际返回空行（`rows: []`）时，才切换为 empty 空状态。

**稳定性契约**：`dataSource` 函数引用是响应式信号。如果直接传内联箭头函数（`<AutoTable dataSource={(q) => fetch(q)} />`），父组件每次渲染都会触发原地重新请求。请务必使用 `useCallback` 稳定引用或声明在组件外部，或使用 `source="name"` 搭配 `AutoConfigProvider`。

**本地 data 模式例外**：若使用本地受控模式（`<AutoTable data={rows} />`），数据全由调用方状态管理。若调用方在请求前自行清空状态（`setRows([])`），组件将直接接收空数组并渲染空态。若需享受无白屏原地 SWR 平滑刷新体验，请迁移至 `dataSource` 或 `source` 模式。

### 分批执行本地查询

对于内存中的平铺数据，可从包根入口导入 `createAsyncDataSource`。渲染之间请保持数据源引用稳定，记录发生变化时替换输入数组。

```tsx
const dataSource = useMemo(
  () => createAsyncDataSource(rows, columns),
  [rows, columns],
);
return <AutoTable id="inventory" rowKey="id" columns={columns} dataSource={dataSource} />;
```

适配器先筛选，再做稳定的多列排序，返回当前页和筛选后的总数。传入相同列配置可保留自定义比较器。计算在主线程分批执行，查询变化时旧请求在检查点取消。单次比较过慢仍可能延迟输入。每次翻页都会重新计算，频繁翻页或大批量导出筛选结果时优先使用服务端。

选择、汇总和导出遵循 `dataSource` 规则。树形数据请使用 `data`。

### 大型本地数据集

安装 Playwright Chromium 后运行 `pnpm build && node scripts/bench-table.mjs`。
基准分别测量筛选和提取名称后自然排序的耗时（五次取中位数），再测一次虚拟表格挂载、跳至末行和垃圾回收后保留的 JS 堆内存。1 万和 10 万行场景均保留全部数据。百万行场景先筛选到 1 万行再构建行模型，未测试直接滚动百万条匹配结果。

首次选中行或通过行菜单查找记录时，表格会为整个数据源建立索引，包括隐藏的子孙行。基准不包含这次交互。大型交互式数据集可考虑通过 `dataSource` 在服务端筛选和排序。

## 导出与设置

`handle.export(format, scope)` 即使状态行显示错误也会 resolve，错误不会再抛出。远程表的 `scope: "filtered"` 会逐页拉取。总数无效或变化、分页行数与预期不符、导出范围内出现重复行键时会抛 `RAC-TABLE-EXPORT-PAGE`，不会下载半份文件。

布局、排序、筛选和导出默认进 `config.storage`（即 `localStorage`），也可再走 `config.settings`。`settings.save` / `load` 失败会显示 "Could not save settings" 和重试按钮。内存中的表格继续可用。

设置对话框打开期间，背后的表格实时预览布局改动；**确定**保存草稿，**取消**丢弃。**重置当前页**只把当前页签的活动预设恢复为默认值（包含列定义里的 `hidden` / `pin`），没有差异时禁用。预设按页签划分，其编辑器折叠在**管理预设**之后。密度是分段控件，`默认` 跟随 `density` 属性与 `config.density`。筛选编辑器编辑的是扁平条件列表，嵌套组只能通过 JSON 编辑器修改。`filterable: false` 的列不会出现在字段下拉框和 JSON 字段白名单中，持久化筛选恢复时也会剔除这些列。对话框可拖拽并保持固定高度，以保证预览可见。

设置里的筛选 JSON 不合法时，显示翻译后的 "Invalid filter"，警告 `RAC-TABLE-FILTER`，并保留上一次筛选。`between` 必须是两项数组。`in` 必须是数组。设置弹窗点击确定时，FilterEditor 与高级 JSON 编辑器中留空的输入（`""`、空 `in` 数组、两端全空的 `between`）都会视为未设置并省略。数字列包含非数字内容时点击确定会报 `RAC-QUERY-VALUE` 并保持对话框打开，不可筛选字段报 `RAC-QUERY-FIELD`；数字、日期、时间列不提供 `contains`。

`AutoTable` 会读取当前远程数据源的 `DataSourceCapabilities`（`createRestDataSource` 与 `createZmApiDataSource` 自动推导并附带；自定义数据源可通过 `withDataSourceCapabilities` 或 `createHttpDataSource({ capabilities })` 声明），并在切换 `dataSource` 或 `source` 时实时联动 UI：

- **筛选操作符与逻辑组**：`FilterEditor` 仅提供数据源声明支持的操作符与匹配逻辑（`and`/`or`），无可用操作符时禁止新增条件；提交不兼容的筛选（如换源后残留的 `or` 分组或不支持的操作符）时在点击确定拦截并报 `RAC-QUERY-UNSUPPORTED`。默认 REST（`createRestDataSource`）的文本筛选与列头单选默认使用 `eq`（支持通过清除按钮或再次点击已选单选项清除），隐藏 `or`，并在配置 `filter.operatorSuffix` 或 `filter.arrayFormat` 后自动解锁对应操作符与多选框。
- **列头筛选**：支持 `in` 时 `ColumnFilter` 渲染多选复选框（`in`）；仅支持 `eq` 时（含默认 REST 与 `zm_api` 日期／时间列）渲染可清除的单选框（`eq`）；两者均不支持时隐藏列头新建筛选入口。
- **排序联动**：`sort: "none"`（如 REST `sort: false`）禁用表头排序按钮与设置页“添加排序”；`sort: "single"`（如 REST `sort: { format: "pair" }`）阻止 Shift 多列排序并将设置页排序规则限制为至多 1 条。设置页提交超出能力的排序规则会报 `RAC-QUERY-UNSUPPORTED`。
- **REST 提交前检查**：使用内置 REST 序列化时，表格会在应用设置、表头排序或筛选、内嵌搜索前检查完整查询。参数冲突等错误会保留原查询，不保存设置，也不调用 `onQueryChange`。设置弹窗保留草稿，其他入口在表格内显示可关闭的错误。传入的受控 `query` 仍由父组件决定。若配置了自定义 `filter.serialize` 或 `sort.serialize`，自动预检会跳过，以免重复调用；可显式调用 `source.explain(query)`。
- 本地 `data` 表格与 `createJsonDataSource` 保留完整的操作符、逻辑组和多列排序能力；`createZmApiDataSource` 仅额外限制日期／时间列的 `in`/`notIn`。如需精确匹配空字符串，请以编程方式构造查询或使用自定义筛选界面。

内置远程适配器包括 `createHttpDataSource`、`createRestDataSource`（GET）、`createJsonDataSource`（POST 完整查询树）与来自 `@zeroman.yang/react-auto-components/zm-api` 的 `createZmApiDataSource`（见 [AutoSearch](auto-search.md#通用-http-rest-与-json-数据源)）。自定义传输层请在非 2xx 响应时抛出 `await parseApiProblem(response)`，表格即可显示 `request_id`；服务端拒绝筛选或排序条件时，请在错误上设置 `invalidQuery: true`，表格会提供「清除筛选」。

`handle.reset()` 清排序、筛选、选择和搜索表单，并把布局收回列的默认值（包含列定义的 `hidden` 与 `pin`）。`handle.refresh()` 重新请求 `dataSource`。`handle.scrollToRow(id)` 在该 id 未加载时什么也不做。

## 前置条件

入口引入一次 `style.css`。同一个源上有多个应用要持久化表格时，设置 `AutoConfigProvider` 的 `namespace`；默认是 `"auto"`。内置的新增/编辑弹窗用的是声明式对话框，不需要 `AutoDialogProvider`。只有 `useAutoDialog()` 需要它。
