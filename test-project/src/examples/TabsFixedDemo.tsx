import { useState } from "react";
import {
  AutoTabs,
  type ComponentDensity,
  type ComponentSize,
} from "@zeroman.yang/react-auto-components";
import { useDemoText } from "../i18n";

const TASK_COUNT = 18;

export function TabsFixedDemo({
  mode,
  size,
  density,
}: {
  mode: "horizontal" | "vertical";
  size?: ComponentSize;
  density?: ComponentDensity;
}) {
  const tr = useDemoText();
  const [value, setValue] = useState<readonly string[]>(["task-12"]);
  const fixedItems = [
    {
      id: "home",
      label: tr("Home"),
      fixed: true,
      content: <p>{tr("Home stays directly reachable.")}</p>,
    },
    {
      id: "inbox",
      label: tr("Inbox"),
      fixed: true,
      badge: 3,
      content: <p>{tr("Important entries stay outside the scrolling area.")}</p>,
    },
  ];
  const tasks = Array.from({ length: TASK_COUNT }, (_, index) => {
    const label = tr("Task {0}", [String(index + 1).padStart(2, "0")]);
    return {
      id: `task-${index + 1}`,
      label,
      content: <p>{tr("Only ordinary task tabs scroll horizontally.")}</p>,
    };
  });

  return (
    <div className="fixed-tabs-demo">
      <p className="auto-muted">
        {tr(
          "Home and Inbox use fixed: true. Open any task and the primary entries remain directly reachable while ordinary tabs scroll.",
        )}
      </p>
      {mode === "vertical" && (
        <p className="auto-badge">
          {tr("Fixed tabs apply to horizontal scrolling layouts only.")}
        </p>
      )}
      <AutoTabs
        mode={mode}
        size={size}
        density={density}
        items={[...fixedItems, ...tasks]}
        value={value}
        onChange={(next) => setValue(next)}
      />
    </div>
  );
}
