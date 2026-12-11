// Select demo catalog: other locales fall back to English.
const messages: Record<string, Record<string, string>> = {
  en: {
    "Grouped & virtualized select": "Grouped & virtualized select",
    Grouped: "Grouped",
    "Grouped options with single and multiple selection.":
      "Grouped options with single and multiple selection.",
    "50,000 grouped options virtualized smoothly in the DOM.":
      "50,000 grouped options virtualized smoothly in the DOM.",
    "Remote & Infinite Scroll": "Remote & Infinite Scroll",
    "Paginated async loading across 10,000 records with debounced search.":
      "Paginated async loading across 10,000 records with debounced search.",
    "AutoSelect — 50,000 Grouped Items (Virtualized)":
      "AutoSelect — 50,000 Grouped Items (Virtualized)",
    "50,000 items across 100 groups are flattened and virtualized so only visible rows mount in the DOM.":
      "50,000 items across 100 groups are flattened and virtualized so only visible rows mount in the DOM.",
    "Search 50,000 SKUs...": "Search 50,000 SKUs...",
    "Selected: {0}": "Selected: {0}",
    None: "None",
    "AutoSelect — Massive Paginated Remote Loading":
      "AutoSelect — Massive Paginated Remote Loading",
    "Simulates 10,000 server-side grouped records loaded 50 per page on open, debounced search, and infinite scroll.":
      "Simulates 10,000 server-side grouped records loaded 50 per page on open, debounced search, and infinite scroll.",
    "Search 10,000 remote users...": "Search 10,000 remote users...",
    "Selected ({0}): {1}": "Selected ({0}): {1}",
    "AutoSelect — Grouped Single & Multiple":
      "AutoSelect — Grouped Single & Multiple",
    "Supports grouped option data with automatic group headers, search, and tag collapsing.":
      "Supports grouped option data with automatic group headers, search, and tag collapsing.",
    "Single Select (Grouped)": "Single Select (Grouped)",
    "Multiple Select (maxTagCount=2)": "Multiple Select (maxTagCount=2)",
    "Choose food...": "Choose food...",
    "Choose multiple...": "Choose multiple...",
    Apple: "Apple",
    Banana: "Banana",
    Mango: "Mango",
    Carrot: "Carrot",
    Spinach: "Spinach",
    "Broccoli (out of stock)": "Broccoli (out of stock)",
    "Sparkling Water": "Sparkling Water",
    Fruits: "Fruits",
    Vegetables: "Vegetables",
    Drinks: "Drinks",
    "Building options… {0}/{1}": "Building options… {0}/{1}",
    Engineering: "Engineering",
    Design: "Design",
    Product: "Product",
    Operations: "Operations",
    Support: "Support",
    "User #{0} ({1})": "User #{0} ({1})",
    "SKU-{0} · Item {1}": "SKU-{0} · Item {1}",
    "Warehouse {0}": "Warehouse {0}",
    Select: "Select",
    Clear: "Clear",
    "No options": "No options",
    "Loading...": "Loading...",
    "Loading more...": "Loading more...",
    "Checkbox, Radio & Form": "Checkbox, Radio & Form",
    "Inline checkbox and radio modes plus AutoForm auto-select integration.":
      "Inline checkbox and radio modes plus AutoForm auto-select integration.",
    "AutoSelect — Checkbox, Radio & AutoForm":
      "AutoSelect — Checkbox, Radio & AutoForm",
    "Same options, grouping, and search logic rendered as inline checkbox/radio controls or inside AutoForm.":
      "Same options, grouping, and search logic rendered as inline checkbox/radio controls or inside AutoForm.",
    'Inline Radio (type="radio")': 'Inline Radio (type="radio")',
    'Segmented (type="segment")': 'Segmented (type="segment")',
    'Segmented Multiple (type="segment", multiple)':
      'Segmented Multiple (type="segment", multiple)',
    "Segmented Control": "Segmented Control",
    'Inline Checkbox (type="checkbox", searchable)':
      'Inline Checkbox (type="checkbox", searchable)',
    'Inside AutoForm (type="auto-select")':
      'Inside AutoForm (type="auto-select")',
    "Dropdown Select": "Dropdown Select",
    "Checkbox Group": "Checkbox Group",
    "Radio Group": "Radio Group",
  },
  "zh-CN": {
    "Grouped & virtualized select": "分组与虚拟列表选择器",
    Grouped: "分组选项",
    "Grouped options with single and multiple selection.":
      "分组选项支持单选和多选。",
    "50,000 grouped options virtualized smoothly in the DOM.":
      "通过虚拟列表流畅显示 50,000 个分组选项。",
    "Remote & Infinite Scroll": "远程加载与无限滚动",
    "Paginated async loading across 10,000 records with debounced search.":
      "对 10,000 条记录进行异步分页加载和防抖搜索。",
    "AutoSelect — 50,000 Grouped Items (Virtualized)":
      "AutoSelect — 50,000 个分组选项（虚拟列表）",
    "50,000 items across 100 groups are flattened and virtualized so only visible rows mount in the DOM.":
      "将 100 个分组中的 50,000 条数据扁平化并虚拟渲染，只挂载可见的行。",
    "Search 50,000 SKUs...": "搜索 50,000 个商品...",
    "Selected: {0}": "已选择：{0}",
    None: "无",
    "AutoSelect — Massive Paginated Remote Loading":
      "AutoSelect — 海量远程分页加载",
    "Simulates 10,000 server-side grouped records loaded 50 per page on open, debounced search, and infinite scroll.":
      "模拟 10,000 条服务端分组记录，打开时每页加载 50 条，支持防抖搜索和无限滚动。",
    "Search 10,000 remote users...": "搜索 10,000 位远程用户...",
    "Selected ({0}): {1}": "已选择（{0}）：{1}",
    "AutoSelect — Grouped Single & Multiple": "AutoSelect — 分组单选与多选",
    "Supports grouped option data with automatic group headers, search, and tag collapsing.":
      "支持分组选项数据、自动分组标题、搜索和标签折叠。",
    "Single Select (Grouped)": "单选（分组）",
    "Multiple Select (maxTagCount=2)": "多选（最多显示 2 个标签）",
    "Choose food...": "选择食物...",
    "Choose multiple...": "选择多个选项...",
    Apple: "苹果",
    Banana: "香蕉",
    Mango: "芒果",
    Carrot: "胡萝卜",
    Spinach: "菠菜",
    "Broccoli (out of stock)": "西兰花（缺货）",
    "Sparkling Water": "气泡水",
    Fruits: "水果",
    Vegetables: "蔬菜",
    Drinks: "饮品",
    "Building options… {0}/{1}": "正在构建选项… {0}/{1}",
    Engineering: "工程",
    Design: "设计",
    Product: "产品",
    Operations: "运营",
    Support: "支持",
    "Checkbox, Radio & Form": "单选、多选与表单集成",
    "Inline checkbox and radio modes plus AutoForm auto-select integration.":
      "平铺单选/多选形态以及在 AutoForm 中的集成示例。",
    "AutoSelect — Checkbox, Radio & AutoForm":
      "AutoSelect — 单选、多选与 AutoForm 集成",
    "Same options, grouping, and search logic rendered as inline checkbox/radio controls or inside AutoForm.":
      "复用同一套选项、分组与搜索逻辑，支持平铺单选框、多选框以及在 AutoForm 中使用。",
    'Inline Radio (type="radio")': '平铺单选（type="radio"）',
    'Segmented (type="segment")': '分段选择器（type="segment"）',
    'Segmented Multiple (type="segment", multiple)':
      '分段多选（type="segment", multiple）',
    "Segmented Control": "分段选择器",
    'Inline Checkbox (type="checkbox", searchable)':
      '平铺多选（type="checkbox"，可搜索）',
    'Inside AutoForm (type="auto-select")':
      '在 AutoForm 中使用（type="auto-select"）',
    "Dropdown Select": "下拉选择",
    "Checkbox Group": "多选框组",
    "Radio Group": "单选框组",
    "User #{0} ({1})": "用户 #{0}（{1}）",
    "SKU-{0} · Item {1}": "SKU-{0} · 商品 {1}",
    "Warehouse {0}": "仓库 {0}",
    Select: "请选择",
    Clear: "清空",
    "No options": "无可用选项",
    "Loading...": "加载中...",
    "Loading more...": "正在加载更多...",
  },
};

export default messages;
