# 变更记录

[English](../../CHANGELOG.md) | **简体中文** | [繁體中文](../zh-TW/CHANGELOG.md) | [日本語](../ja/CHANGELOG.md) | [한국어](../ko/CHANGELOG.md) | [Español](../es/CHANGELOG.md) | [Français](../fr/CHANGELOG.md) | [Deutsch](../de/CHANGELOG.md) | [Português (Brasil)](../pt-BR/CHANGELOG.md) | [Русский](../ru/CHANGELOG.md)

## 0.12.0 - 2027-01-01

- 破坏性变更：组件库现在只为自身渲染的按钮和带 `auto-primary` 类名的按钮设置样式。通过 `headerExtra`、`actions`、`toolbar`、`batchActions`、`extraActions`、`footer`、`render`、`children` 或弹窗 `content` 传入的按钮保留你自己的样式，因此使用 Tailwind CSS 等工具类宿主时不再被覆盖边框、内边距和悬停态。需要保留主按钮外观的宿主按钮请加 `className="auto-primary"`。
- 新增 `@zeroman.yang/react-auto-components/layer.css` 入口，供 Tailwind CSS 4 使用。它把 `style.css` 载入 `rac` 级联层：先声明 `@layer theme, base, rac, components, utilities;`，再 `@import "tailwindcss"` 和 `@import "@zeroman.yang/react-auto-components/layer.css"`，并移除 JS 中的 `style.css` 导入。该层内的 `!important` 规则（如表格表头背景）仍会压过 Tailwind 的 `!` 工具类，因为 `!important` 按相反的层顺序解析；覆盖样式请优先使用 `--auto-*` 变量。
- `AutoTable` 新增 `columnSizing="content"`。它测量已渲染的表头和单元格，保证每列至少容纳不可断开的内容，再分配剩余空间，放不下时在表内横向滚动。已保存的手动宽度优先，其次是列的 `width`，最后才是测量结果。金额和编号列可设 `nowrap: true`，并用 `minWidth` 设置下限。虚拟滚动只测量已挂载的行，滚动过程中列宽可能变化。
- `AutoTable` 新增 `onRowClick(row, event)`。点击落在链接、按钮、表单控件、标签、嵌套表格、可编辑区域、ARIA 按钮／链接／复选框、标记了 `data-rac-no-row-click` 的元素、已被 `preventDefault` 的事件，以及从上一个数据源保留的行上时不会触发。请为键盘用户保留显式的链接或按钮。
- `AutoTable` 新增 `scrollRef`（指向滚动容器，回调 ref 可以返回清理函数）、`recordCount`（在 `pagination={false}` 时替换或隐藏记录数），以及 `classNames`/`styles` 插槽 `root`、`toolbar`、`scroll`、`header`、`row`、`cell`。可设置 `--auto-table-header-bg` 和 `--auto-table-cell-padding` 调整表头与单元格间距。`sortable: false` 的列现在显示静态标题，不再是禁用的排序按钮。
- `config.table.toolbarActions` 可设置 Provider 默认值，如 `{ json: false }`。单表对象按键覆盖，单表传 `true` 或 `false` 会整体替换内置按钮，只有单表可以添加 `extra`。未设置的键现在继承 Provider 配置，而不是始终显示按钮。
- 修复 `AutoTable` 在 `selection={false}` 时把第一列强制压到 44px 的问题。现在只有选择列保持该宽度。
- `AutoForm` 和 `AutoSearch` 新增 `beforeFields` 与 `afterFields`，`AutoTable` 的 `searchLayout` 也支持：它们是主网格字段前后的 React 节点，每个直接子元素占一个网格单元，不参与校验、重置和查询生成。
- `AutoChat` 新增 `loadOlderThreshold`。传入像素距离后，读者滚动到距顶部该范围时请求历史，每次进入该区域只请求一次。加载进行中或失败后忽略请求（失败后用历史按钮重试），内容不足一屏时不会触发。`AutoChat` 还新增 `classNames`/`styles` 插槽 `root`、`header`、`history`、`message`、`body`、`composer`、`footer`。
- `AutoTabs` 新增 `classNames`/`styles` 插槽 `root`、`heading`、`list`、`tab`、`panel`。`AutoDialog` 选项新增 `root`、`header`、`body`、`footer`；自定义 footer 的外层已提供内边距和右对齐布局，需要两端铺开时给内容容器设置 `width: 100%`。
- `AutoSelect` 在根元素上写入 `data-multiple` 和 `data-selected-count`，供宿主工具读取。
- DevTools：`rac components --page <pageId>` 列出独立 `AutoSelect` 的名称、是否多选、选中总数和最多 50 个可见选中标签。收起的标签只计入总数，表单内的选择器仍由表单管理。`rac table <tableRef> layout --page <pageId>` 返回当前渲染的首行 ID、各列表头／单元格／内容矩形（视口 CSS 像素）和溢出标记。空表没有内容矩形。

## 0.11.0 - 2027-01-01

- 主按钮文字改用 `--auto-on-accent`，在深色主题的强调色上显示为深色文字，`--auto-primary-text` 仍可覆盖。自定义 `--auto-accent` 时，请同时设置配套的 `--auto-on-accent`。悬停主按钮时现在保持强调色底色，不再变成浅灰底色。搜索筛选计数和 `AutoSelect` 选项勾选标记使用同一变量。
- 表格加载条跟随 `--auto-accent`，日期面板的**确定**按钮按主按钮样式显示，组件内的原生复选框和单选框跟随强调色。
- `--auto-radius` 现在对按钮、输入框、下拉框和多行文本框生效。这些控件的圆角由该变量推导（默认尺寸小 2px，小尺寸小 4px，大尺寸与之相等），默认外观不变。已经覆盖过 `--auto-radius` 的项目，这些控件会随之变化。
- 现在深色页面（包括系统深色模式）内的任意元素都可以用 `data-auto-theme="light"` 切换为浅色。此前只有 `<html>` 能退出系统深色主题。
- 深色主题和强制浅色主题下，组件容器会设置 `color-scheme`，原生复选框、下拉菜单和滚动条随之匹配。如果在 `data-auto-theme="light"` 之上自行实现深色配色，请同时设置 `--auto-color-scheme: dark`。
- 列拖动手柄改用 `--auto-secondary`，不再使用固定灰色，因此会跟随深色主题。`--auto-muted-fg` 仍可覆盖。
- 气泡弹层、提示、右键菜单和弹窗现在会跟随设置在子树上的 `data-auto-theme`，与下拉菜单和日期面板原有行为一致。通过 `useAutoDialog()` 打开的弹窗使用 `AutoDialogProvider` 所在位置的主题。
- 下拉菜单和日期面板不再复制设置在 `<html>` 或 `<body>` 上的主题，而是直接继承，因此你在 `:root` 上的变量覆盖现在对它们生效。
- 修复 `AutoDialog` 和原生 `<dialog>` 元素内的 `AutoDatePicker` 日历无法操作的问题。日历此前挂载在 `<body>` 上，模态弹窗会在那里屏蔽指针事件并收回焦点，点击会穿过日历落到下面的弹窗或遮罩上。现在日历挂载在所在的弹窗内部。
- 修复多层浮层的 **Escape** 关闭顺序：按下 **Escape** 时只关闭最上层弹出的浮层（`AutoSelect`、`AutoDatePicker` 日历、`Popover`、`AutoTip`），不会连带关闭外层 `AutoDialog`；输入法组合输入期间（含 `keyCode === 229`）忽略 **Escape**。
- 新增入口 `@zeroman.yang/react-auto-components/zm-api`，提供 `createZmApiDataSource`、`serializeZmApiRsql` 及其类型。从主入口导出它们已弃用，下一个次版本移除。
- 任何数据源都可以用带 `invalidQuery: true` 的错误 reject，让表格显示**清除筛选**而不是重试。`ApiProblemError` 接受该字段，`apiProblemMeta` 返回该字段，`createZmApiDataSource` 会在 `invalid_rsql` 响应上设置它。把错误码 `invalid_rsql` 当作该标记的行为已弃用，下一个次版本移除。
- `{ type: "select", loadOptions }` 现在可以不写 `options` 并通过类型检查，`Option` 接受 `description`。有两个类型层面的情况变严格了：按 `type === "select"` 收窄后，`options` 可能是 `undefined`；计算得出的 `type` 如果混合了 `"select"` 和没有 `options` 属性的类型（例如 `cond ? "select" : "switch"`），传入 `options` 时不再通过类型检查。改法见[组件接入指南](migration.md#0100-之后的-select-类型变化)。
- 弃用字段类型 `auto-select`、`select-v2` 与 `virtual-select`，请改用 `select`。它们仍可使用，`analyzeFields` 和开发警告会报告 `RAC-FIELD-DEPRECATED`，下一个次版本移除。
- 弃用 `AutoTable` 的 `toolbar` 属性，请改用 `actions`。下一个次版本移除。
- 新增 `analyzeFields(fields, options?)`，无需挂载即可在 Node 或浏览器中检查字段配置，例如用于 CI。它新增诊断码 `RAC-FIELD-BOUNDS`、`RAC-FIELD-COMPONENT` 与 `RAC-FIELD-SEARCH-TARGET`。见 [AutoForm](auto-form.md#挂载前检查字段配置)。
- 编辑时，`AutoForm` 可以跳过未变化的内置控件的渲染。请保持字段定义和布局对象稳定；配置变化时替换它们，不要原地修改。自定义渲染器、已注册组件、操作和动态选项函数仍会收到更新后的值。
- 修复较晚完成的操作删掉较新草稿的问题。`onSubmit` 进行期间做出的编辑，`AutoForm` 现在会保留其草稿。`AutoForm` 和 `AutoDialog` 只删除自己写入或读取后未被替换过的草稿（例如被另一个标签页替换过的草稿会保留）。
- 本地列表达到 1,024 项时，`AutoSelect` 会在首次搜索时缓存转为小写的标签和组名。标签、组名或选项增减时请传入新的 `options` 数组，原地修改大数组不会生效。自定义 `filterOption` 不使用该缓存。
- `AutoChat` 把加载更早历史失败的提示显示在滚动区域下方，不再放进锚定的消息区域内，并把它作为加载更早历史按钮的无障碍说明，便于重试。
- 不兼容变更：移除 `AutoTabs` 的 `extra` 属性（0.5.2 起已弃用），请改用 `actions`。
- 新增 `createAsyncDataSource`，分批对内存中的扁平数据做筛选、排序和分页，查询变化时中止。新增 `compileQuery`，用于重复的本地筛选。
- 使用 REST 数据源时，`AutoTable` 在应用筛选、排序或内嵌搜索前先检查整个查询。查询冲突时保留当前查询。
- 远程导出时若总数变化、某页条数异常或行键重复，以 `RAC-TABLE-EXPORT-PAGE` 中止，不下载不完整的文件。
- 本地表格按稳定顺序排序：数字、布尔值和日期按数值排序，其后是按自然顺序排列的文本，最后是空值和无效值。
- 修复切换数据源时的 `AutoTable` 状态问题：弹窗会关闭，上一数据源保留行的操作被禁用，已取消请求的迟到结果被忽略。查询键现在区分 `-0` 与 `0`。
- 修复 `AutoChat` 在发送期间重新输入相同文本时丢失草稿，以及丢失渲染前一刻的滚动位移。数字与字符串类型的 `conversationKey` 视为不同会话。之前消息发送失败时用 `labels.previousSendError` 提示。
- DevTools 新增 `rac table <tableRef> state`，报告列能力和查询结构，不含行数据和筛选值。

## 0.10.0 - 2026-12-25

- 新增 `createHttpDataSource`、`createRestDataSource`、`createJsonDataSource` 与 `createZmApiDataSource` 数据源适配器，以及 `ApiProblemError`、`parseApiProblem` 与 `apiProblemMeta`。`createHttpDataSource` 统一处理请求头合并（支持静态或异步工厂）、`AbortSignal` 组合、problem JSON 错误解析与响应校验（`RAC-HTTP-RESPONSE`）。
- 新增 `DataSourceCapabilities`、`withDataSourceCapabilities` 与 `getDataSourceCapabilities`，使 `AutoTable` 的设置筛选／排序编辑器、列头排序及列头 `ColumnFilter` 能随数据源能力动态适配。
- `createRestDataSource` 支持 GET 分页、多种排序格式（`colon`、`space`、`prefix`、`repeat`、`pair`、自定义或 `false`）、点路径响应映射及严格扁平筛选，并在创建期拦截参数名冲突（`RAC-QUERY-UNSUPPORTED` / `RAC-QUERY-FIELD`）。`createJsonDataSource` POST 归一化后的完整 `QueryNode` AST（剔除数组中的 `undefined`、保留显式 `null`、归一化单边 `between`、拒绝非有限数字和无效 `Date` 并抛 `RAC-QUERY-VALUE`）。
- 将 `zm_api` 方言隔离到 `serializeZmApiRsql`（通用 `serializeRsql` 保持不变）：支持 `fieldMap`、`fieldTypes`、`allowedFields`、科学计数法纯十进制展开、负数加引号、本地 `date`/`datetime` 格式化与真实公历日期校验、`\x00` 转义、`in`/`notIn` 显式 `null` 拆分、自身属性查表，以及仅作用于 `zm_api` 的 `date`/`datetime` `in`/`notIn` 限制。
- 新增 `compactQuery`、`RAC-QUERY-VALUE`、`RAC-QUERY-UNSUPPORTED` 与 `RAC-HTTP-RESPONSE`。`AutoTable` 在设置筛选与持久化恢复中排除 `filterable: false` 列，`useTableData` 保留 `Date` 与 `undefined`，遇到 `invalid_rsql` 展示 `detail` 与 `request_id` 并提供**清除筛选**（重置内嵌 `AutoSearch` 且避免异步受控下的提前重复请求），`FilterEditor` 维护原始文本草稿以支持 `in`、`between` 与小数的逐字输入。
- `errorMessage` 兼容普通 problem 对象（`detail`/`message`、`request_id`/`requestId`）并跳过空字符串。
- CI/E2E：拆分长耗时引导演示与桥接测试以支持并行 worker，并将发布步骤等待 npm 同步的超时放宽至 6 分钟。

## 0.9.2 - 2026-12-25

- `AutoDialog` 新增 `closeOnBackdrop`、`closeOnEscape` 与 `preventDataLoss`。`beforeClose` 和 `onClose` 现在接收一个 `CloseContext`，其 `cause` 区分 `submit`、`cancel`、`close-button`、`escape`、`backdrop` 与 `programmatic`，`dirty` 表示内部表单是否与打开时的值不同。
- `AutoForm` 新增 `draftKey`、`draftVersion` 与 `draftStorage`，卸载后可恢复未保存的编辑。只有与当前干净值（打开值、重置或提交目标、受控方推送的值）不同的编辑才会存储；受控表单恢复草稿时通过 `onChange` 通知一次，使 `value` 跟上；挂载期间修改 `draftKey` 会警告 `RAC-FORM-DRAFT-KEY`。
- `AutoTable` 新增 `selection`、`resizableColumns` 与 `persistence`，用于纯展示表格：选择列与批量操作栏、列宽调整手柄、存储访问可以分别关闭，其余交互不受影响。
- `AutoTable` 设置对话框打开时在背后的表格上实时预览布局改动；**重置当前页**只恢复当前页签的活动预设，预设编辑器折叠在**管理预设**之后，密度改为分段控件，筛选编辑器编辑扁平条件列表（嵌套组仅通过 JSON 编辑器），对话框可拖拽并保持固定高度以保证预览可见。`handle.reset()` 现在保留列的 `hidden` / `pin` 默认值。
- `[data-size]` 样式不再影响内部控件：工具栏按钮、行操作、分页、下拉选项和标签滚动按钮在任意尺寸与密度组合下保持各自的高度，弹层与浮层暴露 `--auto-control-height`，左侧标签表单在字段报错或含多行文本时标签仍与控件首行对齐。
- `AutoTabs` 新增 `aria-label`、单个标签的 `title` 与 `closeLabel`、`onTabDoubleClick`，以及 `renderPanels={false}` 配合新的 `AutoTabPanel` 和 `panelId`，用于把面板渲染在标签栏之外的分栏布局。
- `AutoTabs` 的 `fixed` 让标签在滚动标签栏左侧保持固定，其余标签独立滚动。
- 表单控件按尺寸统一高度，工具栏标签与 `auto-actions` 和分页中的紧凑原生 select 对齐，`auto-actions` 的标签间距改为 `8px`，避免焦点轮廓被裁切。

## 0.9.1 - 2026-12-18

- 为 `MatchOperator` / `QueryNode` 新增 `ne`、`gt`、`ge`、`lt`、`le`、`notIn` 与 `isNotNull` 操作符，支持 RSQL 序列化与 `AutoTable` `FilterEditor` 配置。
- 修复 `AutoSelect` 下拉菜单在窄触发器及虚拟滚动模式下宽度塌陷导致的选项文字截断问题，并为字符串选项补充 `title` 悬停提示。
- 为 `@zeroman.yang/react-auto-components-devtools` 新增 `components`、`describe`、`set-field`、`patch`、`search` 与 `table` 语义化命令，以及工具栏等待截图首帧时的准备状态提示。

## 0.9.0 - 2026-12-11

- 新增 `AutoSelect` 组件，支持分组选项、虚拟列表、防抖远程搜索、无限滚动以及内联 `checkbox`、`radio` 和 `segment`（单选与多选）模式。
- 新增 `AutoSwitch` 开关组件（`role="switch"`），支持受控/非受控状态、`loading`、`size` 以及 `checkedLabel` / `uncheckedLabel`，并接入 `AutoForm` 的 `type: "switch"` 字段。
- 新增 `AutoDatePicker` 日期组件，采用惰性日历浮层（未展开不挂载日历网格与监听，500 实例无卡顿），支持年月切换、区间选择、时间选择、`shortcuts`、`min`/`max`/`disabledDate`，并接入 `AutoForm` 的 `date`/`datetime`/`daterange`/`datetimerange` 字段。
- `AutoForm` 与 `AutoSearch` 中的 `type: "select"` 字段默认改用 `AutoSelect` 渲染。
- 修复 `AutoForm` 左侧标签与复选框、单选框、开关、多选 `segment` 清空按钮的对齐问题，并支持 `cascader` 多级下拉同行展示。

## 0.8.0 - 2026-12-09

- 新增 DevTools 页面工具栏，支持截图授权与预览、页面检查和日志查看。没有 Playwright 连接时，`rac shot` 可通过授权并验证的当前标签页共享进行截图。

## 0.7.0 - 2026-11-27

- `AutoTabs` 不仅在切换标签后，还会在挂载时以及列表尺寸变化时把激活标签保留在列表的可视区域内。列表会立即定位到位（用户切换标签时仍然平滑滚动），且只有列表自身滚动，因此位于首屏之外的标签栏不会再把页面或外层滚动容器一并拖动过来。
- `AutoMenu` 在根列表上方或下方仍有条目时渐隐对应边缘。分组展开或折叠后都会重新测量，而不只在列表盒子尺寸变化或滚动时更新，固定高度的侧边栏不会再在分组折叠后残留多余的渐隐。
- `AutoChat` 的 **回到最新** 改为显示在历史记录下方的操作栏中，不再是悬浮按钮。助手、工具与错误消息气泡按内容自适应宽度，上限为 `72ch` 或行宽的 82%（用户消息 82%，系统消息 64ch），长回复在宽屏下按可读的行宽换行。
- `AutoTable` 的表尾不再在滚动容器内吸底；`tfoot td` 改为绘制上边框。

## 0.6.2 - 2026-11-27

- 类型声明现在可在 `moduleResolution: "node16"`/`"nodenext"`（TypeScript 7 `tsc --init` 的默认值）下解析：`dist/*.d.ts` 中的相对导入带有明确的 `.js` 与 `/index.js` 扩展名，`AutoForm`、`AutoTable` 等星号重导出重新可用，`DefaultTip` 等具名重导出不再静默退化为 `any`（#1）。
- `pnpm build` 现在会在末尾以 NodeNext 对产出的声明文件做类型检查（`pnpm check:dist-types`），不兼容的导入路径会直接让构建失败，而不会随包发布。

## 0.6.1 - 2026-11-26

- AutoTable 内置编辑对话框不再持久化草稿：取消会丢弃修改，重新打开显示当前行；新增对话框仍会恢复草稿。
- 注册表查找（`config.fields`、`columns`、`rowActions`、`sources`、`tabsSources`）与 `rac` CLI 改用自身属性检查，从 `Object.prototype` 继承的键（如 `constructor`）不再使表单崩溃，也不再被计为注册项与命令。
- `process.env.NODE_ENV` 在 `typeof process` 保护下只读取一次，ESM 产物在打包器未定义该变量时不再抛错。
- 复制操作（JSON 视图、可复制单元格）在 Clipboard API 不可用时明确提示，不再在纯 HTTP 来源上抛错。
- FilterEditor 在数字列上把非数字文本保留为字符串，避免 `NaN` 进入查询与 RSQL。
- 非受控 AutoForm 向开发检查传递实时值，`warnFields` 优先使用实时值而非 `defaultValue`。
- `[data-size]` 排版仅作用于 `.auto-root`、`.auto-overlay` 和 `.auto-popover`，宿主页面自身的 shell 不再被影响。
- 新增 `examples/stress-demo`，用 Playwright 覆盖产品演示未触及的边界：超大表单、10 万行虚拟表格、流式聊天、多层对话框、深层菜单、快速标签／焦点切换与即时搜索连打。

## 0.6.0 - 2026-11-05

- DevTools CLI 自动使用唯一存在 ready 页面的存活服务；响应保留其 `serverId`，并新增 `note` 说明为自动选择。加性行为变更：只有多个服务都有已连接页面时才需要 `--server`。
- 所有存活服务都没有 ready 页面时，一次调用即返回 `RAC-PAGE-NONE`，列出每个服务的 ready/offline 计数与常见原因：通过反向代理或统一入口打开的页面因跨源无法注册、普通 `npm run dev` 不开启控制桥、标签页已关闭或超过 60 秒未 poll。
- `RAC-SERVER-SELECTION` 只列出存活服务并按 ready 优先排序，每项带 `ready`/`offline` 计数、`pages` 摘要及 `next` 命令提示；不泄露令牌或 connectionId。`rac pages` 不带 `--server` 时跨服务聚合输出，`rac health` 在多服务存活时仍需 `--server`。
- CLI 在枚举服务前删除死进程的发现文件（以及端口已拒绝连接的条目），崩溃的服务不再堆积成多服务噪声。桥鉴权、令牌处理与不自动重试修改操作的语义均不变。
- 消费方（如 agent 仓库）需将 `@zeroman.yang/react-auto-components` 与 `@zeroman.yang/react-auto-components-devtools` 升级到同一精确版本（0.6.0）；两个包始终同步发布并验证。

## 0.5.6 - 2026-10-16

- 让服务端对话框取消测试显式控制模拟计时器，避免浏览器操作检查较慢时与保存完成竞争。
- 新增受控 AutoForm 与 AutoSearch 联动示例，直观展示预览、JSON 状态和搜索结果变化。
- 新增可选的服务端 RAC 自动演示：开始／停止按钮、交互锁定、关注区域高亮；每步先留约三秒阅读提示，再执行操作，结果保留至少三秒。
- 每次演示绑定单个页面连接；取消、切换路由或断开连接后停止，不重放修改操作。普通开发、构建和预览保持控制桥关闭。


- 受控 `AutoTable` 查询现在独占页码、排序和筛选：已保存方案不再覆盖它，表头与设置操作仅通过 `onQueryChange` 提议，直到父级采纳。
- `AutoTabs` 为每个缺失的 `tabsSources` 键保持稳定的错误来源，之后注册该键无需重挂载即可恢复。
- Hash/browser 历史适配器隔离订阅者异常（与 memory 历史一致），并按百分号编码的路径分段匹配 `basePath`。
- 声明式 `AutoDialog` 在弹窗保持打开时将 `draftKey` 视为记录身份：切换键重新挂载，相同键保留编辑，过期的在途提交无法关闭后继弹窗。
- `pnpm test` 与 `pnpm test:coverage` 会先构建 DevTools 包，确保基于 dist 的集成测试始终使用最新产物。

## 0.5.4 - 2026-10-16

- 修复空／单边日期区间、必填区间校验、搜索弹层的校验／重置／禁用行为，以及受控上传。
- 保留表单默认值和文件引用身份，完善字段聚焦、区间标签及样式插槽。
- 同步表格选择回调与缓存，重置搜索输入，按当前固定列状态处理拖拽，数字筛选空值不再变成零。
- 父面板激活时通知导航引擎；弹窗内的浮层保留在弹窗中，非安全上下文也能生成本地 UI 标识。
- DevTools 大结果不再导致断连，仅取消对应的中断轮询，保留错误详情，改善检查器的组件归属与动作描述。
- 使用兼容 React Compiler 的 Babel 7；发布前必须通过完整浏览器矩阵，并检查两个打包依赖的名称和版本。

## 0.5.3 - 2026-10-15

- 新增可选的 `@zeroman.yang/react-auto-components-devtools` 包，供 Vite 项目显式开启 agent 访问，支持页面发现、语义检查、明确的单页面命令，以及通过托管或 CDP 连接浏览器截取原页面。
- `AutoNavigationProvider` 提供仅开发时启用的导航发现，无需应用全局变量；生产构建和 preview 保持控制桥关闭。
- 使用本机启动模块、回环/Host/Origin 校验和私有发现文件保护凭据；拒绝过期元素引用、含糊页面目标和畸形请求。
- 组件库与 DevTools 同步版本发布，并以打包产物验证消费；发布说明只维护英文和简体中文，其他语言保持冻结。

## 0.5.2 - 2026-10-11

- `AutoTabs` 新增 `headerExtra`：标签栏左侧、标签行之前的自定义内容（垂直模式在顶部）——返回按钮、标题或 logo，即移动端底部导航模式。
- 废弃 `AutoTabs` 的 `extra` 属性：与 `actions` 重叠（同为右侧容器，仅渲染顺序不同），下个 minor 版本移除。

## 0.5.1 - 2026-10-10

- `AutoTabs` 新增 `tabLayout`（默认 `"scroll"`，可选 `"equal"`）：标签平分行宽——移动端底部导航布局。超长标签以省略号截断，完整文字保留在 `title` 提示中；滚动按钮不再出现。仅水平模式生效。
- 库内所有交互按钮补上 `type="button"`，工具栏、分页、行操作和标签控件不再误触发外层 `<form>` 提交。
- 文档：明确 `AutoTabs` 与 `AutoMenu` 的 `tip` 为按需使用——浮层可能遮挡相邻内容并拦截点击。

## 0.5.0 - 2026-10-10

- 破坏性变更：移除了方向键直接切换标签页。方向键现在仅在标签之间移动焦点；点击或按 Enter/空格才切换面板。
- 新增独立的 `AutoFocus`：最后注册且可见的目标在优先目标变化时获得焦点。它不依赖标签页或路由，不记忆历史焦点，也不区分键盘和鼠标。破坏性变更：移除 tab/workspace 的 `restoreFocus`、`focusTarget` 和 `autoFocusMode`，改用 `AutoFocus` 声明入口。
- 面板内组件可调用 `useAutoTabActive()` 感知所在标签页当前是否可见。外层面板隐藏时，嵌套标签页也能正确上报。
- 基础样式将字段样式扩展到 `.auto-popover` 输入控件，并优化文本字段的 `:focus-visible` 焦点环；标记 `aria-invalid` 的字段聚焦时保持危险色边框。

## 0.4.1 - 2026-10-07

- `AutoSearch` 新增 `moreLayout`（默认 `"inline"`，可选 `"popover"`）：标记 `search: { more: true }` 的字段可收进"更多筛选"浮层，附激活筛选计数徽章与面板内 Search/Reset。`AutoTable` 搜索默认 `"popover"`。

## 0.4.0 - 2026-10-07

- `AutoTable` 新增 `searchInline`：单行工具栏——搜索字段在前、操作与工具在右，标题省略，记录数移至分页栏。所有表格的记录数都从工具栏移入分页栏。
- 破坏性变更：`AutoTip` 组件不再公开导出。提示改由内部机制渲染；通过 `tipComponent` 自定义，或使用仍导出的 `DefaultTip`。

## 0.3.1 - 2026-10-06

- `AutoTable` 展开行稳定渲染详情面板。行渲染退出 React Compiler 的自动 memo 化——此前它缓存了 TanStack 可变的 `getIsExpanded()` 调用，较慢的机器上可能出现"展开图标已切换、详情面板缺失"。
- `AutoChat` 大历史在追加消息时保持暂停视口锚定。消息虚拟化同样退出该 memo 化——此前高负载下前置插入的锚点可能落偏一行。

## 0.3.0 - 2026-10-06

- `AutoTable` 原地切换数据源。更换 `dataSource` 函数或解析后的 `source` 会直接发起新请求而无需重挂载：请求期间保留当前行并显示 `aria-busy` 与进度条，`pageIndex` 重置为 0，选择被清空。`dataSource` 的函数身份是响应式信号——请用 `useCallback` 包裹；内联函数会在每次渲染时重新请求，开发模式会警告一次。
- `AutoTable` 挂载时保留调用方受控 `query.pageIndex` 的初始值。页码归零仅发生在数据源变化时，与挂载无关。
- `AutoTable` 重做工具栏：刷新、设置、导出与 JSON 渲染为紧凑图标按钮；`toolbarActions.mode` 可选 `"icon"`、`"text"` 或 `"both"`，`toolbarActions.extra` 追加自定义工具。选择操作移入独立的选择栏，由 `batchActions` 与 `renderSelectionBar` 配置。标题行左侧新增 `headerExtra`，右侧新增 `actions`。
- `AutoTable` 的 `title` 接受 `ReactNode`，列头支持拖拽排序（`reorderableColumns`，单列 `reorderable: false`）；顺序保存在布局设置中。
- `AutoTabs` 水平标签行溢出时可滚动：两侧出现滚动按钮，激活标签自动滚入视野，`data-overflow` 反映状态。新增 `actions` 属性，在标签栏右侧挂载与 `extra` 对齐的按钮。
- `AutoTabs` 新增 `tabActions`：右键标签页打开菜单；菜单项支持 `icon`、`danger`、`separator`、`disabled`、`hidden`，与表格行操作一致。

## 0.2.0 - 2026-10-04

- 新增 `createAutoAccess`。由宿主在每个浏览器标签页内持有独立的访问状态，并通过 `config.access` 接入。状态变化自动通知消费者，存储命名空间按用户隔离，身份变化会重挂载 Provider 子树。`hasPerm`、`hasRole`、`hasUser`、`hasOrg` 可与自定义 `canAccess` 策略组合。
- 新增暗色主题。调色板自动跟随 `prefers-color-scheme`，在任意祖先元素（通常是 `<html>`）上设置 `data-auto-theme="light"` 或 `"dark"` 可强制指定。
- 为 `AutoTabs` 新增数据接口。用 `({ signal }) => Promise<AutoTab[]>` 函数或 `config.tabsSources` 键代替本地 `items`。加载中显示状态行，失败显示 `error.message` 和重试按钮，未知键警告 `RAC-TABS-SOURCE`，加载完成的项会成为路由子节点。
- 修复 `equal`：数组与键名恰为数字下标的对象不再被判等。
- 修复级联选择在循环选项树上的死循环；虚拟选择下拉现在响应点击外部关闭。
- 统一 `hidden` 解析：菜单、路由与访问检查一致支持函数形式；纯字符串声明的路由子节点会规范化为 `{ id }`。
- 移除已废弃的顶层搜索属性（`match`、`ignoreCase`、`includeNull`、`searchFields`、`more`）与 `AutoSearchPanel` 别名。请在 `field.search` 上指定，并使用 `AutoSearch`。
- 移除 `AutoNavigationProvider` 上已废弃的 `hashSync` 属性；请传 `history={createHashHistory()}`。移除 `tip`／`append` 展示项上已废弃的 `tip` 属性；请使用 `content`。
- README 新增 i18n 集成文档：通过 `config.t` 桥接 react-i18next、各组件标签覆盖，以及 `Field.lang` 键。

## 0.1.4 - 2026-10-03

- 新增 `AutoNavigation`。已挂载的组件登记到路径树上。`goto` 支持相对路径、权限检查和中止信号。只有提交后的位置会同步到 hash、browser 或 memory history。`AutoMenu` 和 `AutoTabs` 可传入 `route`，并跟随当前子节点。
- 新增 `AutoTip` 和 `DefaultTip`。字段、列、菜单和标签的提示改为浮动层。展示类型 `tip` 和 `append` 仍是行内内容。优先级是条目自身的组件、所属组件、`config.form` / `config.table` / `config.tabs` / `config.menu`，然后是 `config.tipComponent`。
- `AutoSearch` 的 `mode` 默认改为 `"instant"`。隐藏字段和 `canAccess` 未通过的字段仍留在值对象里，但不进入查询。搜索选项写在 `search` 上；原来的顶层 `match` 仍然可用。
- `AutoTable` 的 `toolbarActions` 控制刷新、设置、导出和 JSON 按钮的显示。`handle.refresh()` 和 `handle.export()` 仍然可用。两个及以上排序时才显示排序标签。
- 表单支持 `classNames` 和 `styles` 槽、`divider` 展示项，以及 `virtual-select`。

## 0.1.3 - 2026-10-02

- 内置界面文案默认改为英文，这串英文同时是 `config.t` 的键。其他语言请传入 `t`。原先的中文键，例如 `提交` 和 `刷新`，不再是默认值。
- 搜索表单改为 `AutoSearch`（`AutoSearchProps`）。`AutoSearchPanel` 与 `AutoSearchPanelProps` 仍作为已弃用别名保留。
- `Field<T>` 改为按 `type` 的判别联合。`select` 缺少 `options`、标量用在 `daterange` 或 `datetimerange`、标量字段上的 `match: "between"` 都是 TypeScript 错误。`AnyField` 与 `unsafeField()` 仍是逃生舱。
- 开发者错误改为英文 `RacError`，带组件名、修复动作和错误码。见 [errors.md](errors.md)。开发模式会警告未引入样式、空的表格 id、重复的 `rowKey`、没有 options 的选择字段，以及不是两项数组的区间值。
- `AutoConfigProvider` 增加 JSON 注册表：`config.fields`、`config.columns`、`config.rowActions`、`config.sources`。字符串键分别解析 `Field.component`、列的 `render` / `format` / `sort` / `exportFormat`、`RowAction.action` 和 `AutoTable` 的 `source`。字段、列或操作上的函数优先。嵌套 provider 会合并，后写的键覆盖先写的。`data`、`dataSource`、`source` 只能传一个。未知 source 显示 `RAC-TABLE-SOURCE` 和重试。
- 为字段、表格、搜索、表单和弹窗增加稳定的 `data-testid="rac-*"`，不随翻译文案变化。
- 新增 `useAutoTabsWorkspace`，用于动态标签的打开、切换和关闭，支持固定标签和可选的 session 存储。标签可以是 `closable`、`lazy`、`disabled` 或 `loading`。
- 行为说明：[AutoForm](auto-form.md)、[AutoSearch](auto-search.md)、[AutoTable](auto-table.md)、[AutoDialog](auto-dialog.md)、[AutoTabs](auto-tabs.md)、[AutoMenu](auto-menu.md)。包根目录的 `llms.txt` 是代理的入口。
- `v*` 标签会经 GitHub Actions 的 Trusted Publishing 发布到 npm。`./run.sh release` 在干净的 `main` 上把补丁版本加一。

## 0.1.2 - 2026-10-01

- 以 `@zeroman.yang/react-auto-components` 发布。npm 上的 `@zeroman` scope 属于其他账号。

- 新增 AutoChat：消息渲染由调用方掌控，支持流式跟随、历史锚定加载、可选输入框与十语言演示；无新增运行时依赖。
- 在线演示新增「查看代码」弹窗，可查看每个示例的真实源码，支持文件切换、一键复制和 GitHub 跳转。
- React 19 配置驱动的 AutoForm、AutoSearchPanel、AutoTable、AutoDialog、AutoTabs、AutoMenu。
- 支持全局尺寸与密度、表单标签布局、表格配置持久化及可选 XLSX 导出。
- 提供真实 tarball 消费项目、单元测试、类型检查和 Chromium 交互测试。
- 补充 MIT 许可证、贡献指南、GitHub CI、问题模板及 npm 账号与发布说明。

- 文档默认使用英文，提供完整译文和语言切换链接。
