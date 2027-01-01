# AutoTabs

[English](../../auto-tabs.md) | **简体中文** | [繁體中文](../zh-TW/auto-tabs.md) | [日本語](../ja/auto-tabs.md) | [한국어](../ko/auto-tabs.md) | [Español](../es/auto-tabs.md) | [Français](../fr/auto-tabs.md) | [Deutsch](../de/auto-tabs.md) | [Português (Brasil)](../pt-BR/auto-tabs.md) | [Русский](../ru/auto-tabs.md)

标签页。嵌套标签是另一组由 `children` 喂给的 `AutoTabs`，不是菜单。侧栏用 [AutoMenu](auto-menu.md)。


每个 tab 可设置 `tip: ReactNode`，悬停或聚焦时显示浮层，不改变布局。`tipComponent` 可通过 AutoTabs 或单个 tab 传入，嵌套分组继承父组件配置。默认不要设置 `tip`：浮层可能遮挡相邻内容并拦截点击，只在确实需要说明的条目上使用。

优先级为：单项／字段／列参数 → 所属组件参数 → Provider 的组件默认配置（`config.tabs`、`config.form`、`config.table` 或 `config.menu`）→ 全局 `AutoConfigProvider.config.tipComponent` → 内置 `DefaultTip`。自定义组件接收 `{ content, children, placement }`（`AutoTipProps`），需保留触发元素的事件、ref 和无障碍属性。提示通过内部机制渲染；`DefaultTip` 已导出作为内置浮动兜底实现（通过 portal 显示，支持 Escape 关闭，触发元素位置不变）。


```tsx
import { AutoConfigProvider, AutoTabs, DefaultTip, type AutoTipProps } from "@zeroman.yang/react-auto-components";

function AppTip(props: AutoTipProps) {
  return <DefaultTip {...props} placement="bottom" />;
}

<AutoConfigProvider config={{ tipComponent: AppTip }}>
  <AutoTabs items={[{ id: "mock", label: "Mock", tip: "Runs in the browser" }]} />
</AutoConfigProvider>
```

可用 `classNames` 追加类名，用 `styles` 传入各部位的 React 行内样式。可用键为 `root`, `heading`, `list`, `tab`, `panel`。

## 用法

```tsx
import { AutoTabs } from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

<AutoTabs
  items={[
    { id: "one", label: "其一", content: <p>第一页</p> },
    { id: "two", label: "其二", content: <p>第二页</p>, disabled: true },
  ]}
/>
```

`headerExtra` 放在标签行左侧，`actions` 放在右侧——配合 `tabLayout="equal"` 即移动端底部导航模式：

```tsx
<AutoTabs
  tabLayout="equal"
  headerExtra={<button type="button">返回</button>}
  actions={<button type="button">更多</button>}
  items={[
    { id: "home", label: "首页", content: <p>首页</p> },
    { id: "me", label: "我的", content: <p>我的</p> },
  ]}
/>
```

## 行为与属性

| 属性 | 行为 |
| --- | --- |
| `items` | 每个标签要有稳定的 `id`。`hidden`（布尔或函数）以及 `canAccess` 不通过的标签会被去掉。 |
| `source` | 远程加载标签项：`({ signal }) => Promise<AutoTab[]>` 函数，或 `config.tabsSources` 的键。加载中显示状态行； rejection 显示 `error.message` 和重试按钮；未知键显示 `RAC-TABS-SOURCE`。未知键的错误来源按键保持稳定，之后注册该键会自动恢复，重试按钮始终会重新拉取。`items` 和 `source` 只能提供一个；配合 `route` 时，加载完成的项会成为路由子节点。 |
| `route` | 可选 `AutoRouteConfig`（`{ name?: string, defaultChild?: string }`）。直接接入 [AutoNavigation](auto-navigation.md) 组件导航树；选中项由路由状态驱动，点击标签调用 `goto()`。 |
| `value` | 受控路径，从根开始的 id 列表。嵌套选择是 `["parent", "child"]`。与 `route` 互斥（`RAC-TABS-ROUTE-VALUE`）。 |
| `defaultValue` | 非受控的初始路径。 |
| `onChange(path, item)` | **不捕获。** 抛错时由 React 报告。受控模式下，你还没提交的路径保持上次的值。 |
| `mode` | 默认 `"horizontal"`。`"vertical"` 把标签竖排。 |
| `tabLayout` | 默认 `"scroll"`：标签保持内容宽度，超出时整行滚动。`"equal"` 把行宽平分给所有标签——移动端底部导航布局。超长标签以省略号截断，完整文字保留在 `title` 提示中。仅水平模式生效；`mode="vertical"` 时忽略。 |
| `keepMounted` | 默认 `true`：未选中的面板仍挂载，局部状态还在。`false` 会卸载它们。 |
| `onRefresh` | 设置后，该标签显示刷新按钮。**不捕获。** |
| `loading` | 在标签文字后加省略号。不阻止选择。 |
| `size`、`density` | 覆盖 provider。标签先读 `config.tabs`，再读全局的 size 和 density。 |
| `disabled` | 标签仍可见，但不能选。默认选中会跳过禁用标签。 |
| `closable` | 分组提供了 `onClose` 时显示关闭按钮。焦点在该标签上时，Delete 也会请求关闭。 |
| `fixed` | 水平滚动布局下，标签保持在左侧固定组，其余标签独立滚动。固定不影响 `closable`；垂直和等分布局忽略此属性。 |
| `onClose(path, item)` | 请调用方移除这个标签。**不捕获。** 嵌套组上报完整路径。调用方自己更新 `items`。 |
| `lazy` | 默认 `false`。`true` 在第一次打开时才挂载面板。 |
| `renderPanels` | 默认 `true`。设为 `false` 时只渲染标签栏，可在布局其他位置用 `AutoTabPanel` 放置内容。 |
| `panelId` | `renderPanels={false}` 时，`(tabId) => string` 设置每个触发器的 `aria-controls`；把同一个值作为 `id` 传给对应的 `AutoTabPanel`。不传则触发器不带 `aria-controls`，而不是指向一个永远不会渲染的面板。 |
| `aria-label` | 标签列表的无障碍名称，默认使用翻译后的 `Tabs`。 |
| `title`、`closeLabel` | 单个标签的原生提示和关闭按钮无障碍名称。`title` 覆盖等分布局的默认提示；`closeLabel` 覆盖翻译后的 `Close {label}`。 |
| `onTabDoubleClick(event, item)` | 标签触发器的双击处理，无需查询渲染后的 DOM。 |
| `actions` | 标签栏右侧的操作按钮区域。 |
| `headerExtra` | 标签栏左侧、标签行之前的自定义内容（垂直模式在顶部）——返回按钮、标题或 logo，即移动端底部导航模式。 |
| `tabActions` | 标签页右键菜单动作集合。菜单项支持 `icon` 图标、`danger` 危险色、`separator` 分隔线、`disabled` 与 `hidden`，与表格行操作一致。省略则不启用右键菜单。 |

某一项如果有 `children`，就用嵌套标签代替 `content`。`defaultActive` 是嵌套层的非受控 id。

面板组件可通过 `useAutoTabActive()` 感知所属标签页当前是否处于激活和可见状态。

分栏布局可设置 `renderPanels={false}`，并用驱动 `AutoTabs` 的同一个选中状态驱动每个 `AutoTabPanel`。面板默认 `keepMounted`；`lazy` 会在首次激活时才挂载。保留但处于非激活状态的面板通过 `useAutoTabActive()` 返回 `false`，编辑器和轮询可据此暂停，同时保留草稿与滚动状态。`AutoTabPanel` 渲染 `role="tabpanel"`；给它传 `id={panelId(tab.id)}` 和 `aria-label`，触发器就能指向它，辅助技术也能命名它。

```tsx
<AutoTabs
  aria-label="打开的编辑器"
  items={tabs}
  value={[activeId]}
  renderPanels={false}
  panelId={(id) => `editor-panel-${id}`}
  onChange={([id]) => setActiveId(id)}
/>
{tabs.map((tab) => (
  <AutoTabPanel
    key={tab.id}
    id={`editor-panel-${tab.id}`}
    aria-label={tab.label}
    active={tab.id === activeId}
    lazy
  >
    {editors[tab.id]}
  </AutoTabPanel>
))}
```

当水平标签栏超出容器宽度时，两端会自动出现平滑滚动按钮。滚动到达两端边界时按钮自动禁用，原生滚动条保持隐藏，切换选中项时会自动平滑滚动确保激活项可见。只有非固定标签的列表自身滚动：挂载时以及列表尺寸变化时，激活项会立即定位到位，不做动画，也不会带动外层页面滚动。`tabLayout="equal"` 会取代这一行为：每个标签平分行宽，超长标签截断显示，滚动按钮不再出现。

当提供 `route` 时，由 `AutoNavigation` 全权接管当前选中的标签。使用 `route` 时应省略 `value`；若两者同时传入，`route` 优先并打印开发警告 `RAC-TABS-ROUTE-VALUE`。

## 动态标签

`useAutoTabsWorkspace` 在没有路由器的情况下维护一组页面。把 `tabsProps` 传给 `AutoTabs`。`open` 会新增页面；如果这个 id 已经打开，就切过去并保留草稿。

```tsx
import {
  AutoTabs,
  useAutoTabsWorkspace,
} from "@zeroman.yang/react-auto-components";

const pages = {
  home: { title: "工作台", render: () => <p>固定标签</p> },
  order: {
    title: "订单",
    render: ({ tab, setState }) => (
      <input
        aria-label="草稿"
        value={typeof tab.state === "string" ? tab.state : ""}
        onChange={(event) => setState(event.target.value)}
      />
    ),
  },
};

export function Orders() {
  const workspace = useAutoTabsWorkspace({
    workspaceId: "orders",
    pages,
    defaultTabs: [{ id: "home", page: "home", pinned: true }],
  });
  return (
    <>
      <button
        type="button"
        disabled={!workspace.ready}
        onClick={() =>
          workspace.open({
            id: "order:1",
            page: "order",
            title: "订单 1",
            params: { orderId: "1" },
          })
        }
      >
        打开订单
      </button>
      {workspace.ready && <AutoTabs {...workspace.tabsProps} />}
    </>
  );
}
```

固定标签没有关闭按钮，并始终位于左侧，普通工作区标签独立滚动。关掉当前标签时，会选中下一个可用的邻居。`beforeClose` 返回 `false` 或抛错都会取消关闭。关闭按钮上的抛错会通过 `config.notify` 显示。标签、选中项、`params` 和 `state` 在挂载后从 `sessionStorage` 恢复。等到 `ready` 再调用 `open`。`storage: false` 只放在内存里。`"local"` 或存储适配器可以选择别的存储。键是 `${namespace}:tabs:${workspaceId}`。

`tabsProps` 会打开 `lazy` 和 `keepMounted`：面板第一次访问时挂载，之后保持挂载。组件不会自己删标签。`onClose` 请工作区移除它。

## 前置条件

入口引入一次 `style.css`（开发模式 `RAC-CSS-MISSING`）。`AutoConfigProvider` 可选。

方向键仅在标签之间移动焦点，不切换面板。点击标签或按 Enter/空格才会激活对应面板。

## 自动聚焦

标签页只管理选择、可见性和挂载。在面板内放置 [AutoFocus](auto-focus.md) 即可声明编辑入口。缓存、懒加载和嵌套面板均可使用，鼠标、键盘或程序切换行为一致，不记忆上次编辑位置。

```tsx
<AutoTabs items={[
  { id: "editor", label: "Editor", content: (
    <AutoFocus><input aria-label="Name" /></AutoFocus>
  ) },
  { id: "notes", label: "Notes", content: (
    <AutoFocus><textarea aria-label="Notes" /></AutoFocus>
  ) },
]} />
```

从包中导入 `AutoTabs` 和 `AutoFocus`。原有 tab/workspace 的 `restoreFocus`、`focusTarget` 和 `autoFocusMode` 选项已移除，参见[迁移说明](migration.md#自动聚焦)。
