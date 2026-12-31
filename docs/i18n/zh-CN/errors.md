# 错误码

[English](../../errors.md) | **简体中文** | [繁體中文](../zh-TW/errors.md) | [日本語](../ja/errors.md) | [한국어](../ko/errors.md) | [Español](../es/errors.md) | [Français](../fr/errors.md) | [Deutsch](../de/errors.md) | [Português (Brasil)](../pt-BR/errors.md) | [Русский](../ru/errors.md)

开发者错误抛出 `RacError`，或在开发模式 `console.warn`。正文始终是英文：

```text
[Component] 哪里错了。
Fix: 怎么改。
Code: RAC-…
Docs: https://github.com/Zeroman/react-auto-components/blob/main/docs/errors.md#rac-…
```

界面文案仍走 `config.t`。`RacError.userKey` 是英文源句，宿主照旧翻译。控制台和异常本身保持英文，方便模型按报错修改。

## RAC-FOCUS-TARGET

AutoFocus 的 `target` 不是有效的 CSS 选择器。在注册或更新选项时抛出错误，不会等到异步焦点解析时才报错。

修复：为 AutoFocus 的 `target` 传入有效的 CSS 选择器或 DOM ref。

## RAC-FIELD-OPTIONS

`type` 为 `select`、`radio`、`checkbox`、`cascader` 或已弃用的 select 别名，但没有 `options`，或 `options` 是空数组。带 `loadOptions` 的 `select` 不需要 `options`。

修复：传入 `options` 数组，或 `(values) => Option[]`。`select` 也可以改传 `loadOptions`。`autocomplete` 可以不传，它是带可选建议的文本框。

## RAC-FIELD-RANGE

`type` 为 `daterange` 或 `datetimerange`，但模型字段或当前值不是两项数组。

修复：把字段类型写成 `[start, end]`。`dateValue` 默认 `"string"`（`YYYY-MM-DD`）。`"timestamp"` 存本地时区的毫秒时间戳。`null` 表示该端不限制。

标量字符串或数字在 TypeScript 里直接报错，错误文本含 `RAC-FIELD-RANGE`。模型若是数组类型则能通过编译；运行值长度不是 2 时，开发模式会警告。

## RAC-FIELD-BETWEEN

`match: "between"` 的模型字段或当前值不是 `[from, to]`。

修复：存成两项元组。标量不会命中任何行。`Field<T>` 上这同样是类型错误。

## RAC-FIELD-CUSTOM

`type: "custom"` 既没有 `render` 也没有 `component`。

修复：传入 `render(context)`，或把 `component` 设为 `AutoConfigProvider` 的 `config.fields` 里的键。

## RAC-FIELD-DUPLICATE

两个字段 `name` 相同。表单挂载时 `defaults` 抛出。

修复：名字唯一。`title`、`tip`、`append`、`button` 没有名字，不参与检查。

## RAC-FIELD-BOUNDS

`analyzeFields` 发现内置整数、浮点数或百分比字段的数值下限高于上限。

修复：让 `min` 小于或等于 `max`。

## RAC-FIELD-COMPONENT

`analyzeFields` 在提供的 `components` 注册表自身属性中没有找到对应的控件函数。显式指定的 `render` 优先。

修复：更正控件键，或传入包含上层 Provider 注册项的完整注册表。

## RAC-FIELD-SEARCH-TARGET

`analyzeFields` 发现 `search.searchFields` 列表为空，或搜索目标不在提供的 `searchKeys` 中。

修复：提供有效的查询键。省略 `searchFields` 时使用字段名。

## RAC-FIELD-DEPRECATED

字段使用了 `type: "auto-select"`、`"select-v2"` 或 `"virtual-select"`。它们是 `"select"` 的已弃用别名，下一个次版本移除。字段仍可正常使用；`analyzeFields` 将其报告为警告。

修复：改用 `type: "select"`。渲染的控件和接受的属性相同。

## RAC-FORM-DRAFT-KEY

`AutoForm` 的 `draftKey` 在表单保持挂载时被修改。草稿只在挂载时读取一次，后续编辑仍写入打开时的键。开发环境警告。

修复：按记录给表单加 `key`（`key={recordId}`），让每个 `draftKey` 挂载自己的表单并恢复自己的草稿。

## RAC-CSS-MISSING

开发模式在 `:root` 上读不到 `--auto-text`。样式表会设置这个变量。没引入样式时页面是乱的，DOM 里看不出原因。

修复：在应用入口写一次 `import "@zeroman.yang/react-auto-components/style.css"`。

## RAC-TABLE-XLSX

调用了 `export("xlsx")`，但没有传 `exportXlsx`。

修复：`import { exportXlsx } from "@zeroman.yang/react-auto-components/xlsx"`，并传入 `exportXlsx={exportXlsx}`。界面仍显示翻译后的 "Configure the XLSX export adapter"。

## RAC-XLSX-DEP

xlsx 适配器加载不到 `exceljs`。它是 `optionalDependency`，普通安装可能把它跳过。

修复：`pnpm add exceljs`。CSV 和 JSON 不需要它。

## RAC-TABLE-EXPORT-PAGE

远程导出时分页数据不一致或出现重复行键，因此没有保存文件。

修复：使用正整数 `pageSize` 和稳定的非负整数 `total`，保持排序稳定、行键唯一。除末页按剩余行数返回外，每页应返回完整行数。界面显示翻译后的 "Export data is incomplete. Try again."。

## RAC-TABLE-ROWID

已加载的行里 `rowKey` 缺失或重复。仅开发警告。

修复：每行要有稳定且唯一的字符串。选择、展开和 `scrollToRow` 都用它。

## RAC-TABLE-ID

`AutoTable` 的 `id` 是空的，设置会写到 `${namespace}:table:`。仅开发警告。

修复：每张表传一个稳定的 id。

## RAC-COLUMN-COMPONENT

列的 `component` 未在 `AutoConfigProvider` 的 `config.columns` 中注册时，开发模式警告 `RAC-COLUMN-COMPONENT`，单元格使用默认格式。注册该键，或在列上提供 `render`、`format`、`sort`；列上的函数优先。

## RAC-ROW-ACTION

行菜单动作缺少 `onClick`，且 `action` 不是已注册的 `config.rowActions` 键时，选择该动作会在状态行显示 `RAC-ROW-ACTION`。提供 `onClick` 或注册对应的 `action`；两者都有时 `onClick` 优先。

## RAC-TABLE-SOURCE

`source` 是 `AutoConfigProvider` 的 `config.sources` 中的数据源键。未知键会显示 `RAC-TABLE-SOURCE` 和重试按钮。注册该键，或改用 `data` / `dataSource`；三者只能提供一个。

## RAC-TABLE-FILTER

设置里的筛选 JSON 不是合法查询。界面仍显示翻译后的 "Invalid filter"，并保留上一次的筛选。

修复：分组是 `{ kind: "group", operator: "and" | "or", children }`。条件是 `{ kind: "condition", field, operator, value }`，`field` 必须是允许筛选的列键。`between` 的值是 `[from, to]`。`in` 的值是数组。

## RAC-QUERY-BETWEEN

`serializeRsql`、`serializeZmApiRsql`、`createRestDataSource` 或 `createJsonDataSource` 收到的 `between` 条件值不是两项数组。

修复：使用 `[from, to]`，任一端可为 null 表示单边范围；清空值可省略该条件。

## RAC-QUERY-FIELD

`serializeRsql`、`serializeZmApiRsql`、`createZmApiDataSource`、`createRestDataSource`、`createJsonDataSource` 或 `AutoTable` 拒绝了字段名：不安全标识符（通用 `serializeRsql` 要求 `/^[\w.]+$/`；`zm_api` 要求 ASCII 字母开头且仅含字母/数字/下划线、不支持点号）、REST 字段或内置分页／排序参数名为空或含空白／控制字符、不在 `allowedFields` 中，或 `AutoTable` 在不可筛选列上提交了筛选。

修复：使用合法标识符／参数名，用 `fieldMap` 映射行字段键，把服务端字段名加入 `allowedFields`，移除条件，或只对服务端可查询列启用 `filterable`。

## RAC-QUERY-VALUE

`serializeZmApiRsql`、`createRestDataSource`、`createJsonDataSource` 或 `AutoTable` 设置筛选校验拒绝了非法值：非有限数字（`NaN`/`Infinity`）、无效 `Date`、`zm_api` 中不存在的真实日历日期／时间（如平年 `"2026-02-29"`、世纪平年 `"1900-02-29"`）、对象、非数组的 `in`/`notIn` 值、与 `fieldTypes` 不匹配的值（包括非日期／时间类型传入 `Date`）、CSV 数组项含逗号、非字符串类型的 `contains`，或数字列上的非数字文本。`AutoTable` 会保持设置对话框打开并显示该错误。

修复：传入与字段类型匹配的有限数值。SQL NULL 使用 `isNull`/`isNotNull`；空选择直接省略条件，不要发送空字符串或 `in=()`；数字列只输入数字。

## RAC-QUERY-UNSUPPORTED

`createRestDataSource` 或 `AutoTable` 设置校验拒绝了目标数据源无法无歧义表达的查询或配置：创建 REST 时启用的内置分页／排序／pair `orderParam` 参数重名、多项或空 `or` 分组（含嵌套空 `or`，同时保留空 `and`）、重复参数键、与静态 URL/`params` 或保留分页／排序参数冲突、未配置或不允许的操作符、`null` 比较、`ignoreCase: true`、空 `in`/`notIn`、`sort: false` / `sort: "none"` 时仍带排序，或 `format: "pair"` / `sort: "single"` 传入多字段排序。

修复：为启用的分页／排序参数配置互不冲突的名称，配置对应选项（`filter.operatorSuffix`、`filter.arrayFormat`、`filter.serialize`、`sort.format`、`fieldMap` 或 `capabilities`）、简化查询条件，或改用 `createJsonDataSource` POST 完整查询 AST。

## RAC-HTTP-RESPONSE

`createHttpDataSource`（或基于它的 REST/JSON/zm_api 适配器）收到了非 JSON 响应、缺失／非法的 `rowsPath` 或 `totalPath`、不安全的路径段，或 `parseResponse` 返回了非法的 `{ rows, total }` 结果。

修复：返回合法的 JSON 数组、`{ rows, total }` 或 `{ items, total }`，校准 `response.rowsPath` 与 `response.totalPath`，或提供自定义 `parseResponse`。

## RAC-DIALOG-PROVIDER

在 `AutoDialogProvider` 之外调用了 `useAutoDialog()`。

修复：在该树外包一层 `<AutoDialogProvider>`。`AutoConfigProvider` 不提供弹窗，而且是可选的。声明式 `<AutoDialog open>` 不用这个 hook。

## RAC-TABS-ROUTE-VALUE

同时向 `AutoTabs` 传入了 `route` 和 `value`。

修复：在使用 `route` 驱动的导航模式下省略 `value`；由 `AutoNavigation` 全权接管当前选中的标签页。

## RAC-TABS-SOURCE

`source` 不是 `AutoConfigProvider` 的 `config.tabsSources` 中的标签页数据源键。未知键会显示 `RAC-TABS-SOURCE` 和重试按钮。

修复：注册该键，或改用本地 `items` 或函数；`items` 和 `source` 只能提供一个。

## RAC-SERVER-NONE

未发现匹配的开发服务。

Fix: 通过 RAC_AGENT=1 开启 Vite 插件，并在项目根目录运行 CLI。

## RAC-SERVER-SELECTION

存在多个存活的开发服务。

响应只列出存活服务并按 ready 页面数优先排序，每项包含 `serverId`、`url`、`root`、`ready`、`offline` 与 `pages` 摘要；`next.command` 直接给出下一步命令。当恰好只有一个存活服务存在 ready 页面时，命令会自动选用该服务，不再返回本错误。

Fix: 使用发现结果中的 --server <serverId> 显式选择。运行不带 --server 的 rac pages 可查看每个服务的页面列表。

## RAC-PAGE-NONE

没有开发页面连接。

存在多个存活服务时，CLI 会一次性跨服务报告本错误：消息中列出每个服务的 ready/offline 计数与 URL，而不是逐个试错。常见原因：页面通过反向代理或统一入口打开（跨源，无法注册）、服务未以 RAC_AGENT=1 启动、或标签页已关闭或超过 60 秒未 poll。

Fix: 用服务自身的 localhost 地址打开应用，或运行 rac open（多个服务时加 --server <serverId>）。

## RAC-PAGE-SELECTION

存在多个已连接页面。

Fix: 运行 rac inspect，后续每条命令指定 --page <pageId>。

## RAC-PAGE-DISCONNECTED

目标页面已断开或正在刷新。

Fix: 检查页面并显式选择 ready 页面；不要自动重试修改操作。

## RAC-PAGE-REF

元素引用缺失或过期。

Fix: 对目标页面重新运行 rac inspect，并使用当前 ref。

## RAC-PAGE-ACTION

目标元素不支持此操作。

Fix: 选择可见、启用且适合该操作的目标，填写操作需选择可编辑元素。

## RAC-PAGE-NAVIGATION

页面没有唯一的 RAC 导航 provider。

Fix: 挂载一个 AutoNavigationProvider，或使用可见控件。

## RAC-DEVTOOLS-AUTH

请求不是已认证的本机控制桥请求。

Fix: 使用当前项目发现凭据，从 localhost 及匹配的来源发起请求。

## RAC-DEVTOOLS-INPUT

参数、JSON 或接口路径无效。

Fix: 运行 rac help --json，按文档修正参数。

## RAC-DEVTOOLS-EVAL

JavaScript 求值未开启。

Fix: 确有需要时，在开发插件中显式设置 allowEval: true。

## RAC-DEVTOOLS-TIMEOUT

命令或可见性等待超时；已发送的动作可能已经执行。

Fix: 重试前检查目标页面，并等待相关状态。

## RAC-DEVTOOLS-BROWSER

无法准备托管浏览器或浏览器连接。

Fix: 安装 Playwright 和 Chromium；无显示环境使用 headless，并检查配置的连接地址。

## RAC-DEVTOOLS-SCREENSHOT

目标页面无法提供所请求的截图，或屏幕共享授权失败。

Fix: 在该页面的 DevTools 工具栏授权共享当前标签页，或使用托管页面、配置 browserEndpoint。整页截图需要 Playwright；不使用其他页面替代。

## RAC-DEVTOOLS-RESULT

命令结果超过 524288 个 UTF-8 字节（512 KiB）。动作已经执行，但结果未交付；页面仍保持连接。

修复：缩小命令输出（减少元素或缩小 eval 返回值），重新检查页面；不要直接重复修改操作。

结果无法序列化为 JSON（例如循环引用或 BigInt）时也使用此错误码，页面保持连接。应返回 JSON 兼容的数据；只执行一次序列化，传输重试不会重复执行 getter 或 `toJSON`。

## RAC-DEVTOOLS-COMMAND

页面命令失败。

Fix: 检查页面，修正命令后再重试。
