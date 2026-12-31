# React Auto Components DevTools

供 agent 操作基于 React Auto Components 构建的项目的可选开发工具。组件库和工具请安装配套版本。首版支持 Vite 项目，不向生产构建或 preview 服务注入浏览器控制能力。

## 安装与开启

```sh
pnpm add -D @zeroman.yang/react-auto-components-devtools
```

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { reactAutoComponentsDevtools } from "@zeroman.yang/react-auto-components-devtools/vite";

export default defineConfig({
  plugins: [react(), reactAutoComponentsDevtools()],
});
```

使用 `RAC_AGENT=1 pnpm dev` 启动。不设置此环境变量时，桥默认关闭。也可在专用 agent 配置中显式传入 `enabled: true`。插件选项只在服务端使用，不要将会话令牌放入公开环境变量。

插件自动注入页面客户端，在 Vite 根目录的 `.rac/servers/` 写入私有发现文件。请将 `.rac/` 加入 `.gitignore`。CLI 从当前目录向上查找；使用 `--discovery-dir <path>` 可以指定其他发现目录。本仓库根 demo 将发现文件写到仓库根目录。不猜测固定开发端口。只接受本机回环连接及同源浏览器请求，即使应用本身通过局域网地址提供访问。

## 多服务与自动选择

同一 Vite root 可能同时运行多个 dev server（例如常驻服务加上隔离验收用的另一个端口）。CLI 在执行命令前会探测所有发现的服务，并跨服务统计 ready 页面数：

- 恰好只有一个服务存在 ready 页面：所有命令自动使用该服务，响应保留 `serverId` 并新增 `note` 说明是自动选择，首次调用无需 `--server`。需要固定目标时传 `--server <serverId>`。
- 所有服务都没有 ready 页面：一次调用即返回 `RAC-PAGE-NONE`，消息中列出每个存活服务的 `ready`/`offline` 页面计数与 URL，并给出常见原因：页面通过反向代理或统一入口打开（跨源，无法注册）、服务未以 `RAC_AGENT=1` 启动（普通 `npm run dev` 不开启控制桥）、或标签页已关闭或超过 60 秒未 poll。不会逐个服务试错。
- 多个服务都有 ready 页面：返回 `RAC-SERVER-SELECTION`，只列出存活服务并按 ready 数优先排序，每项包含 `serverId`、`url`、`root`、`ready`、`offline` 与 `pages` 摘要（`pageId`、`title`、`url`、`status`），`next.command` 直接给出下一步命令。凭据与 connectionId 不会出现在响应中。

`rac pages` 不带 `--server` 时聚合输出全部发现的服务，包括没有页面的服务和不可达的服务（标记 `unreachable`）；带 `--server` 时保持单服务输出。`rac health` 报告单个服务的能力，多个服务存活时仍需 `--server`。显式 `--server` 不会漂移到其他服务，`--page` 只在选定服务内解析。通过反向代理或统一入口打开的页面无法向控制桥注册（跨源），请使用服务自身的 localhost 地址打开开发页面。

CLI 在枚举服务前会删除进程已不存在（或端口已无监听）的发现文件，崩溃的服务不会堆积成长期的多服务噪声。清理只针对本工具写入且确认失效的文件，不影响正在运行的服务。

## Agent 入口

在项目的 agent 指引中加入：

> 使用 `pnpm exec rac inspect` 发现开发页面。多个页面时，根据标题和 URL 选择目标，后续每条命令都带上它的 `--page` ID。使用 inspect 返回的 ref，不猜测选择器。通过 `pnpm exec rac help --json` 查看命令契约。页面断开后不要隐式切换目标。

```sh
pnpm exec rac inspect
pnpm exec rac inspect --page <pageId>
pnpm exec rac click <ref> --page <pageId>
pnpm exec rac fill <ref> "新值" --page <pageId>
pnpm exec rac wait <ref> --page <pageId> --timeout 5000
pnpm exec rac goto table:local --page <pageId>
pnpm exec rac console --page <pageId>
```

命令返回 JSON。未选定页面且存在多个页面时，inspect 返回 `selection_required` 和页面列表；其他命令拒绝有歧义的目标。每条命令仅操作一个页面，结果带有页面 ID。新页面不会抢走目标。刷新保留页面 ID 并替换连接；复制页面会获得独立 ID。关闭或过期的页面标记为 offline。刷新或超时打断的命令不自动重试，因为点击或提交可能已经执行。

检查结果包含可见交互元素、可访问名称、支持的操作，以及基于 RAC DOM 语义识别的组件分组。ref 指向本次检查的元素，在下一次检查或页面刷新后失效。`fill` 触发原生 input/change 事件以更新 React 受控输入；`submit` 经过表单正常的校验和提交流程；`validate` 只报告原生 HTML 有效性，不代表异步业务校验已完成。`wait` 等待已有引用的元素变为可见；新创建的元素需重新 inspect 后发现。自定义控件可通过其可见操作元素探索。

`AutoNavigationProvider` 在开发模式下自动提供导航能力，无需应用设置全局变量。未使用该 provider 的页面仍可进行 DOM 操作；导航命令会报告能力缺失。存在多个导航 provider 时返回歧义错误，不自动挑选。交互成功仅表示动作已执行，不保证后续数据请求全部结束，应再次检查或等待相关状态。

## 多宽度巡检

```sh
pnpm exec rac responsive --page <pageId>
```

使用 `rac open` 创建的托管页面 ID。命令保持原高度，依次将页面宽度调整为 320、375、414、768、1024、1280 和 1440 CSS 像素。每次调整后等待两个动画帧再测量。`data.samples` 返回各宽度的布局结果，包含疑似遮挡，但不提供可操作的引用。

相邻采样点的横向溢出状态不同时，命令会二分查找，在 `data.boundaries` 中返回相差 1 像素的一对宽度。若两个采样点状态相同，中间的问题可能漏检；同一区间内的多次变化也可能漏检。即使检查失败，命令也会尝试恢复原视口。页面自身的尺寸变化处理逻辑仍可能改变应用状态，操作前请重新执行 `inspect`。非托管页面可用 `rac layout`。

## 检查视口布局

```sh
pnpm exec rac layout --page <pageId>
```

在要测试的每个视口尺寸下分别运行这条只读命令。它不会滚动、调整窗口大小或点击。`data.viewport` 返回当前视口尺寸，`data.overflowX` 表示文档超出视口的宽度，单位为 CSS 像素。宽表格在自身容器内滚动时，页面可以没有横向溢出。

`data.checked` 统计采样控件数。`data.blocked` 列出疑似被遮挡的控件，包含新引用 `ref`、采样区域 `box` 和中心点命中的元素 `centerHit`。检查在控件可见区域内测试中心和四个靠近角落的点，跳过禁用控件、屏外内容及设置了 `pointer-events: none` 的控件。弹窗可能有意遮挡背景，采样也无法保证实际点击成功。该命令会替换旧引用，不返回文本或输入值。

## 巡检可见表单

```sh
pnpm exec rac audit --page <pageId>
```

该只读命令检查所选页面上可见的 AutoForm 和 AutoSearch 主表单，每个搜索面板只计一次。`data.checked` 是实际检查的表单数，`data.unavailable` 列出无法检查的组件。错误数为零时，先核对这两项，确认检查覆盖了目标表单。

`data.errors` 和 `data.warnings` 分别统计错误和警告数。`data.diagnostics` 先列错误，再列警告，不包含输入值。巡检会刷新引用，可在下次检查前将问题的 `component.ref` 传给 `describe`。

## 读取单个组件

选定页面后，先列出可见组件，再读取目标结构。需要当前值或操作控件时才执行局部检查。

```sh
pnpm exec rac components --page <pageId>
pnpm exec rac describe <id-or-ref> --page <pageId>
pnpm exec rac inspect --component <id-or-ref> --page <pageId>
```

优先使用返回的唯一 `id`（DOM id 或测试标识，例如 `rac-table-orders`）。缺少 id 或有重名时，使用最新的 `ref`。每次成功调用 components、describe 或 inspect 都会替换旧引用，工具栏检查也一样。找不到目标或目标不唯一时会报错。多服务时还要指定服务。

- `components` 在 `data.components` 返回类型、名称、可选 id 和 ref。
- `describe` 在 `data` 返回可见字段的键、类型、必填标记、标签、可用的原生输入上下限和直接子组件。表格还返回可见列键、可用的字符串行键、加载状态、已渲染行数，以及可用的内置新增、编辑、删除、批量删除或刷新控件。这两个命令都不读取字段值。可见标签可能包含业务信息。

开发模式下，AutoForm 和 AutoSearch 主表单的 `describe` 结果还包含 `data.diagnostics`。每条诊断提供错误码、严重程度、字段名、通过可见性与权限检查后的字段索引（从 0 开始）、问题和修复建议。分析使用当前值和已注册控件，不返回输入值，也不会推断允许查询的键。空数组表示本次检查未发现问题，属性缺失表示诊断不可用。
- 局部 `inspect` 沿用顶层 elements 和当前值。先按最近所属组件筛选，再应用 300 个控件的上限。嵌套搜索可用 describe 返回的子组件 ref 单独检查。行内控件可带 `rowId`。

结果只反映当前渲染的界面，无法推断未渲染的虚拟行、隐藏字段或服务端权限。控件可操作不代表写入成功。`state` 仍返回导航状态。

## 按字段键填写并检查搜索进度

使用 components、describe 或 inspect 最新返回的组件 ref。下面假设手动搜索面板含 name 字段。按需应用，核对结果后再重置。

```sh
pnpm exec rac components --page <pageId>
pnpm exec rac set-field <searchRef> name Atlas --page <pageId>
pnpm exec rac search <searchRef> state --page <pageId>
pnpm exec rac search <searchRef> apply --page <pageId>
pnpm exec rac search <searchRef> reset --page <pageId>
```

`set-field` 接受 AutoForm 或 AutoSearch 的 ref 和一个可见字段键。它沿用 fill 的事件和 DOM 值，包括开关的 true/false 和原生下拉框的选项值。复合控件请单独操作具体控件 ref。隐藏、重名、禁用或过期目标会失败。填写不会提交表单，即时搜索会随编辑触发。

`search state` 保留现有引用，返回模式、可见草稿 QueryNode、partial、phase、revision 和可见错误提示。草稿排除无权访问的字段。partial 表示部分参与搜索的字段未返回，例如已关闭的弹层、自定义渲染器或对象值。phase 初始为 idle，编辑可进入 draft，搜索校验和回调执行时为 pending，之后为 resolved 或 failed。revision 是变化计数。手动表单可能在计数变化前就被校验拦截，请检查 alerts。resolved 只表示搜索回调已完成，仍需单独核对表格加载状态和结果。

apply 和 reset 各点击一次原有控件。executed 只确认动作已发出。超时后不要自动重试。

## 操作已渲染的表格

使用最新引用和大小写完全匹配的行 ID。describe 返回的新弹窗 ref 和子 AutoForm ref 可以配合使用。

```sh
pnpm exec rac components --page <pageId>
pnpm exec rac table <tableRef> state --page <pageId>
pnpm exec rac table <tableRef> explain '{"sort":[{"id":"name","desc":false}]}' --page <pageId>
pnpm exec rac table <tableRef> rows --page <pageId>
pnpm exec rac table <tableRef> get <rowId> --page <pageId>
pnpm exec rac table <tableRef> edit <rowId> --page <pageId>
pnpm exec rac components --page <pageId>
pnpm exec rac describe <dialogRef> --page <pageId>
pnpm exec rac set-field <childFormRef> name Nebula --page <pageId>
pnpm exec rac table <newDialogRef> save --page <pageId>
```

- `state` 保留当前引用，返回加载与分页状态、数据来源、是否受控、可见列及各列的筛选操作符、逻辑组与排序能力、是否启用自动预检，以及生效的排序和筛选树结构。不会返回行数据或筛选值。隐藏或无权访问的字段会被省略。列、排序项、筛选节点各最多 300 个，筛选树最大深度为 32。若省略了查询项或达到限制，`partial` 为真。表格上仍显示预检错误时，`rejectionCode` 表示被拒绝的提案，生效查询保持不变。设置弹窗草稿需单独检查。
- `explain` 只检查独立的候选设置。传入含 `filter`（QueryNode）或 `sort` 的 JSON 对象，省略项按空处理。只接受可见列、最多 300 个筛选节点和 300 个排序项。请提供完整条件，设置会忽略的空条件会被拒绝。成功时 `checked: "settings"` 表示通过表格规则，`"rest"` 表示还通过了内置 REST 序列化。失败时读取 `supported: false`、`code` 和 `fix`。不会执行自定义序列化函数、发请求、修改表格或更新引用。此检查不能验证服务端行为。命令行可能保留历史，请使用非敏感示例值。
- `apply <JSON-object>` 用与 `explain` 相同的规则检查后提交一次。仅在获准替换查询时使用。它同时替换筛选和排序，省略项会清空，页码归零，页大小不变。非受控模式沿用表格的设置持久化逻辑，受控模式由父组件决定是否接受。若查询显示不完整、表格弹窗打开或受控表格没有变更回调，返回 `blocked`。校验未通过时返回 `supported: false`。
- `verify <receipt>` 只读检查最近一次 `apply` 返回的标识。提交返回 `proposed`，回调抛错时为 `unknown`。不得自动重放。查询尚未匹配时返回 `not-applied`（父组件可能仍在处理），标识失效时为 `stale`。查询匹配后返回 `loading`、`error` 或 `ready`。可重复执行验证。`ready` 附带分页信息和总数，仅表示当前查询已有可用结果，不能证明设置已持久化或服务器返回内容正确。
- `rows` 返回 loadState、从零开始的 pageIndex、pageSize、total 和最多 300 个已渲染的行 ID。`get` 按列键返回单元格显示文本，每格最多 1000 个字符。合并单元格可能缺失。`found: false` 仅说明当前渲染范围内没有这一行。可以先筛选、翻页或滚动。`refresh` 点击原有刷新控件。
- `add`、`edit <rowId>` 和 `delete <rowId>` 打开原有弹窗。重新检查并核对弹窗的 table.tableId、operation 和 rowId。使用 `table <dialogRef> cancel` 取消。仅在获准删除单条记录时使用 `table <dialogRef> confirm-delete <sameRowId>`。save 无法确认删除。这些命令不处理批量删除。
- save 和 confirm-delete 返回 outcome。`invalid` 表示校验阻止提交。`rejected` 表示发生异常，可能已部分写入，请检查可见错误提示。`resolved` 表示提交回调已完成且允许关闭弹窗。五秒内未确认则为 `unknown`。不要自动重试写操作。重新检查，等表格就绪再单独核对行和单元格。持久化和 ID 生成由宿主负责。

## 批量填写并定位结果

描述新增弹窗后，使用返回的子表单引用和最新弹窗引用。保存后重新发现表格。

```sh
pnpm exec rac patch <formRef> '{"name":"Nebula","budget":5000}' --page <pageId>
pnpm exec rac table <dialogRef> save --page <pageId>
pnpm exec rac components --page <pageId>
pnpm exec rac table <tableRef> wait-for name Nebula --timeout 5000 --page <pageId>
pnpm exec rac table <tableRef> find name Nebula --page <pageId>
```

- `patch` 接受 AutoForm 或 AutoSearch 的 1 到 50 个字符串、数字或布尔 DOM 值。先校验值的类型，再按 JavaScript 键顺序逐个执行 set-field。前面的编辑可以显示后续字段，也可能触发即时搜索。completed 只确认事件已执行。stopped 返回已执行的键、失败字段和修复提示。已完成的修改会保留，请先检查再继续。不会自动提交。
- 保存结果为 invalid 或 rejected 时，`errors` 列出可见错误的 field 和 message。弹窗级错误的 field 为 null。异步或自定义提示可能需要重新检查。
- `find` 在就绪表格的可见列中精确匹配去除首尾空白的显示文本。`wait-for` 轮询同一表格直至匹配或超时，默认 5 秒，最长 30 秒。两者返回 count、最多 300 个匹配的 rowIds 和 truncated。修改前确认唯一匹配。命令不会改变筛选条件、滚动、翻页或重试写操作。目标可能在请求前已存在，请核对 ID 和变更后的值。

## 观察表单和搜索数据如何改变界面

在本仓库运行 `pnpm dev:agent`，打开终端显示的本地地址，在 AutoForm 或 AutoSearch 下选择 **RAC 联动演示**。这些示例也支持手动输入。RAC 操作真实控件，触发正常的 React 变更回调。

点击**开始演示**可观看引导演示。开发服务端逐步检查当前控件，通过与 CLI 相同的通道发送真实 RAC `fill` / `click` 命令。每次先显示提示并高亮需要关注的区域，约三秒后才修改数据，变化后的结果再保留至少三秒。演示期间暂时阻止页面的手动交互，**停止**和 Esc 仍可使用；完成、取消或连接异常后解除锁定。停止时已经发出的命令可能执行完毕，但不会再执行后续步骤。

一次演示绑定当前页面和当前连接，其他已打开的页面不受影响；刷新、切换路由或断开连接都会结束演示，不会自动重试。只允许运行 Vite 插件可选 `demos` 配置中预先声明的命名场景，界面不能提交可执行代码或任意命令步骤。本仓库的步骤定义位于 `test-project/racDemoScenarios.ts`。所有演示请求沿用本地来源和发现令牌验证。普通开发模式、静态构建和预览不会启用此功能。

```sh
pnpm rac inspect
# 根据标题和 URL 选择目标页面，替换以下所有占位符。
pnpm rac goto form:rac --page <pageId>
pnpm rac inspect --page <pageId>
pnpm rac fill <project-name-ref> "Nebula" --page <pageId>
pnpm rac fill <project-budget-ref> "4800" --page <pageId>
pnpm rac fill <enabled-ref> true --page <pageId>
# 新字段出现后重新检查，接下来全部使用新的 ref。
pnpm rac inspect --page <pageId>
pnpm rac fill <internal-code-ref> "RAC-001" --page <pageId>
```

观察**实时预览**卡片和**当前值**同步变化。启用后会出现内部代码字段；重置会恢复 Atlas、预算 1200 和未启用状态。受控 `AutoForm` 每次变更都更新演示页面的状态，同一份状态驱动预览，无需提交即可观察效果。

```sh
pnpm rac goto search:rac --page <pageId>
pnpm rac inspect --page <pageId>
pnpm rac fill <project-name-ref> "Atlas" --page <pageId>
```

**即时**模式下，结果从六条变成两条，只显示 Atlas 和 Atlas Mobile；重置恢复全部六条。要观察**手动**模式，重新检查后把“搜索模式”下拉框填为 `manual`，再修改项目名称。条件草稿会变化，已应用条件和结果保持不变；使用当前 ref 点击“搜索”按钮后才应用草稿。筛选状态时，使用 inspect 返回的“活跃”或“已暂停”对应的 `options[].value`；DOM 选项值是索引，并不是模型中的 `active` / `paused` 字符串。

上面的 ref 都是占位符，不是固定 ID。根据控件的可访问名称和支持的动作，在目标组件内选择控件。每次 inspect 都会使旧 ref 失效；导航或新字段出现后要重新检查。多个服务都有 ready 页面时还需加上 `--server <serverId>`（见[多服务与自动选择](#多服务与自动选择)）。`fill` 通过事件修改字段值，不会直接替换任意组件数据对象。搜索结果在校验及 `onSearch` 后更新，每次动作后都应核对可见结果；托管页面可使用 `rac shot` 截取实时预览和结果列表。

## 截图与托管页面

每个已连接的开发页面顶部都有紧凑的 **RAC** 入口，点击可展开 DevTools 工具栏，点击**收起**可再次折叠。**隐藏**会移除入口，避免遮挡页面控件；按 **Alt+Shift+D** 可恢复或将工具栏置顶。隐藏不会停止正在进行的共享。**授权截图**会请求浏览器共享当前标签页，**停止共享**会结束共享；**测试截图**可预览图片，**检查页面**显示当前检查结果（并使旧 ref 失效），**日志**显示近期警告和错误。工具栏只在开发控制桥启用时出现，文档或开放的 Shadow Root 内的原生模态弹窗打开时仍可使用。`AutoDialog` 等响应外部点击关闭的浮层，点击工具栏时同样会关闭。请先完成截图授权再打开这类浮层：共享在后续截图中持续生效，无需再次点击。

目标页面没有 Playwright 连接时，`rac shot` 会展开工具栏并等待授权截图。请在浏览器选择器中选择**当前标签页**。Chromium 的 Region Capture 会验证共享目标是否为该页面；选择了其他目标或无法验证时会拒绝截图。此兜底需要安全上下文中的受支持桌面版 Chromium，仅截取可见视口（包括工具栏或收起后的入口），不会录制音频。共享会持续供后续截图使用，直到用户停止、浏览器结束共享或页面断开；新会话需重新获得浏览器授权。

需要托管页面、无头截图或整页截图时，安装 Playwright 及 Chromium：

```sh
pnpm add -D playwright
pnpm exec playwright install chromium
pnpm exec rac open
pnpm exec rac shot --page <pageId> --out .rac-shots/page.png
```

`open` 创建可见浏览器页面；CI 中可传 `--headless`。`shot` 截取指定页面本身，不刷新页面、不重建路由；`--full` 使用 Playwright 截取整页。手动打开的页面可通过 `browserEndpoint`（本机 Chromium CDP 地址）接入 Playwright，也可使用上面的工具栏授权兜底。绝不另开替代页面。浏览器能力与 RAC 组件能力分别报告。

## 配置与生命周期

- `enabled`：默认取 `process.env.RAC_AGENT === "1"`，插件仅在开发服务生效。
- `allowEval`：默认 `false`，需显式开启后才允许 `eval` 命令。
- `discoveryDir`：默认是最终 Vite 根目录下的 `.rac/servers`。
- `browserEndpoint`：可选的本机 Chromium CDP 地址，用于接入现有浏览器。

页面标题和 URL 在变化时更新，并以一秒检查覆盖 history 更新。轮询或回执的短暂失败会有限重试，页面动作不会重放。开发服务重启会创建新会话。

服务每次启动生成令牌，控制请求需验证令牌；令牌只写入限制访问权限的发现文件。所提供的 HTML 不包含任何机密：页面加载同源的 `/__rac/bootstrap.js` 模块，该模块只有在回环、Host 和 Origin 检查通过后才会拿到令牌。即使应用通过局域网地址提供访问，页面标记本身也不会泄露凭据——请保持桥的回环限制不被放松。正常退出时清理发现文件；死进程遗留的文件由 CLI 自动删除，其余不可达条目只作报告、绝不信任。不要分享这些文件。服务关闭时还会拒绝未完成命令并关闭自己启动的浏览器；外部接入的浏览器只断开连接，不关闭其页面。

一个插件实例同一时间只服务一个运行中的开发服务器。把同一个 `reactAutoComponentsDevtools()` 对象挂到第二个正在运行的服务上会被拒绝并报 `RAC-DEVTOOLS-INPUT`；请为每个运行中的服务创建新的插件实例。前一个服务释放后按顺序复用同一实例仍然受支持，包括 Vite 的重启流程。

## 复现表格查询测试

在仓库根目录运行 `RAC_SEEDS=1,14,42 pnpm exec vitest run tests/table-query-exploration.test.tsx`。每个种子生成 24 步受控表格操作。测试在 jsdom 中检查实际渲染的行、回调次数和提交标识，不连接开发服务器。如果模型与表格不一致，测试会缩减出能复现同类问题的操作序列，并打印可加入该测试文件的 Vitest 用例。保留种子便于复查，把缩减后的操作序列用于长期回归。

## 维护者发布流程

组件库与 DevTools 在同一仓库维护，初期版本同步。同时更新两个包的版本及 DevTools 的组件 peer 依赖。`pnpm prepare:test-project` 打包两份产物并安装到测试项目，测试项目不使用工作区链接消费它们。

发布工作流校验标签、验证打包消费，然后先发布组件库、再发布 DevTools。发布脚本查询已存在版本并跳过，使部分成功的发布能够续跑。预发布版本使用 npm 的 `next` 标签，稳定版本使用 `latest`。每个 npm 包需单独配置发布权限或 Trusted Publisher。本地实现和验证不会发布任何包。

结果传输有大小限制：成功结果超过 512 KiB（UTF-8）时，客户端返回 `RAC-DEVTOOLS-RESULT`，不会断开页面连接。动作已经执行，绝不自动重放。错误详情和控制台记录会限长截断。结果接口最大接受 2 MiB；命令输入仍限制为 64 KiB。
