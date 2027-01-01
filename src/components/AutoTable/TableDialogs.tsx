import type { QueryPreflight } from "../../internal/queryPreflight";
import { useLayoutEffect, useRef, useState } from "react";
import { isProductionBuild } from "../../core/env";
import type { TipComponent } from "../../core/tip";
import { useAutoText } from "../../core/i18n";
import { AutoDialog } from "../AutoDialog";
import { SettingsPanel } from "./SettingsPanel";
import {
  prepareFilterForSubmit,
  prepareSortForSubmit,
  type FilterRuleOptions,
} from "./filterRules";
import {
  active,
  isActiveTabDefault,
  replaceActive,
  resetActiveTab,
  type Layout,
  type TableSettings,
} from "./settings";
import type { AutoColumn, TableQuery } from "./types";
import type { Field } from "../../core/types";

export interface TableDialogsProps<T extends object> {
  id: string;
  getId: (row: T) => string;
  columns: readonly AutoColumn<T>[];
  formFields: readonly Field<T>[];
  tipComponent?: TipComponent;
  preflight?: QueryPreflight;
  filterRules?: FilterRuleOptions;
  sourceRefresh: () => void;
  // Settings dialog
  draft: TableSettings | null;
  setDraft: (settings: TableSettings | null) => void;
  defaultLayout?: Partial<Layout>;
  saveSettings: (settings: TableSettings) => void;
  /** True when `query` is controlled: settings apply proposes through `onQueryChange`; the parent owns the effective query. */
  controlled: boolean;
  query: TableQuery;
  setLocalQuery: (query: TableQuery) => void;
  onQueryChange?: (query: TableQuery) => void;
  // Edit dialog
  edit: { kind: "add" | "edit"; row?: T } | null;
  closeEdit: () => void;
  onAdd?: (values: T) => void | Promise<void>;
  onEdit?: (row: T, values: T) => void | Promise<void>;
  // Delete dialog
  deleting: T[] | null;
  setDeleting: (deleting: T[] | null) => void;
  onDelete?: (rows: T[]) => void | Promise<void>;
  /** Removes the deleted rows from the selection through the table so `onSelectionChange` fires with the remaining rows. */
  removeSelection: (rows: readonly T[]) => void;
}

export function TableDialogs<T extends object>({
  id,
  getId,
  columns,
  formFields,
  tipComponent,
  filterRules,
  preflight,
  sourceRefresh,
  draft,
  setDraft,
  defaultLayout,
  saveSettings,
  controlled,
  query,
  setLocalQuery,
  onQueryChange,
  edit,
  closeEdit,
  onAdd,
  onEdit,
  deleting,
  setDeleting,
  onDelete,
  removeSelection,
}: TableDialogsProps<T>) {
  const tr = useAutoText();
  // An old validation or mutation can settle after the dialog was replaced.
  const activeMutation = useRef<typeof edit | typeof deleting>(null);
  useLayoutEffect(() => {
    activeMutation.current = edit ?? deleting;
    return () => {
      activeMutation.current = null;
    };
  }, [edit, deleting]);
  const [settingsTab, setSettingsTab] = useState<keyof TableSettings>("layout");
  const keys = columns.map((c) => c.key);
  const exportKeys = columns
    .filter((c) => c.export !== false)
    .map((c) => c.key);
  const isCurrentTabDefault = draft
    ? isActiveTabDefault(draft, settingsTab, keys, defaultLayout, exportKeys)
    : true;

  return (
    <>
      <AutoDialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open) {
            setDraft(null);
            setSettingsTab("layout");
          }
        }}
        title={tr("Table settings")}
        width={680}
        draggable
        extraActions={
          <div className="auto-settings-footer-left">
            <button
              data-rac-button=""
              type="button"
              className="auto-settings-link-btn"
              data-testid="rac-settings-reset-tab"
              disabled={isCurrentTabDefault}
              onClick={() => {
                if (!draft) return;
                setDraft(
                  resetActiveTab(
                    draft,
                    settingsTab,
                    keys,
                    defaultLayout,
                    exportKeys,
                  ),
                );
              }}
            >
              {tr("Reset tab")}
            </button>
            <span className="auto-settings-footer-hint">
              {tr("Previewing live · Save on OK")}
            </span>
          </div>
        }
        content={
          draft && (
            <SettingsPanel
              value={draft}
              columns={columns}
              filterRules={filterRules}
              onChange={setDraft}
              tab={settingsTab}
              onTabChange={setSettingsTab}
            />
          )
        }
        onSubmit={() => {
          if (draft) {
            // Throws RacError on invalid sort/filter rules so AutoDialog
            // keeps the settings dialog open and shows the repair message.
            const sort = prepareSortForSubmit(
              active(draft.sort),
              columns,
              filterRules,
            );
            const filter = prepareFilterForSubmit(
              active(draft.filter),
              columns,
              filterRules,
            );
            const nextDraft = {
              ...draft,
              sort: replaceActive(draft.sort, sort),
              filter: replaceActive(draft.filter, filter),
            };
            const next = {
              ...query,
              pageIndex: 0,
              sort,
              filter,
            };
            const error = preflight?.(next);
            if (error) throw error;
            // Explicit Settings apply saves the full preset catalog in both
            // modes; in controlled mode the effective table query still only
            // changes when the parent accepts the proposed `onQueryChange`.
            saveSettings(nextDraft);
            if (!controlled) setLocalQuery(next);
            onQueryChange?.(next);
          }
        }}
      />
      <AutoDialog<T>
        tipComponent={tipComponent}
        open={!!edit}
        extraActions={
          !isProductionBuild &&
          edit && (
            <span
              hidden
              data-table-id={id}
              data-table-action={edit.kind}
              data-table-row={edit.row ? getId(edit.row) : undefined}
              data-available={!!(edit.kind === "add" ? onAdd : onEdit)}
            />
          )
        }
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title={edit?.kind === "add" ? tr("Add record") : tr("Edit record")}
        fields={formFields}
        defaultValue={edit?.row}
        // Only the add form resumes a draft. An edit draft would outlive the
        // record: closing with Cancel kept it, and reopening showed the stale
        // values instead of the current row.
        draftKey={edit?.kind === "add" ? `${id}:add:new` : undefined}
        showReset
        onSubmit={async (values) => {
          if (!edit || activeMutation.current !== edit) return;
          if (edit.kind === "add") await onAdd?.(values);
          else if (edit.row) await onEdit?.(edit.row, values);
          if (activeMutation.current === edit) sourceRefresh();
        }}
      />
      <AutoDialog
        open={!!deleting}
        extraActions={
          !isProductionBuild &&
          deleting?.length === 1 && (
            <span
              hidden
              data-table-id={id}
              data-table-action="delete"
              data-table-row={getId(deleting[0])}
              data-available={!!onDelete}
            />
          )
        }
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={tr("Delete")}
        content={
          <p>{tr("Delete these {0} records?", [deleting?.length ?? 0])}</p>
        }
        confirmLabel={tr("Delete")}
        onSubmit={async () => {
          if (!deleting || activeMutation.current !== deleting) return;
          await onDelete?.(deleting);
          if (activeMutation.current !== deleting) return;
          removeSelection(deleting);
          sourceRefresh();
        }}
      />
    </>
  );
}
