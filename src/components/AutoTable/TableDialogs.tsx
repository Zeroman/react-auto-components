import { isProductionBuild } from "../../core/env";
import type { TipComponent } from "../../core/tip";
import { useAutoText } from "../../core/i18n";
import { AutoDialog } from "../AutoDialog";
import { SettingsPanel } from "./SettingsPanel";
import { deriveFormFields } from "./deriveFormFields";
import { active, type TableSettings } from "./settings";
import type { AutoColumn, TableQuery } from "./types";
import type { Field } from "../../core/types";

export interface TableDialogsProps<T extends object> {
  id: string;
  getId: (row: T) => string;
  columns: readonly AutoColumn<T>[];
  formFields?: readonly Field<T>[];
  tipComponent?: TipComponent;
  sourceRefresh: () => void;
  // Settings dialog
  draft: TableSettings | null;
  setDraft: (settings: TableSettings | null) => void;
  saveSettings: (settings: TableSettings) => void;
  /** True when `query` is controlled: settings apply proposes through `onQueryChange`; the parent owns the effective query. */
  controlled: boolean;
  query: TableQuery;
  setLocalQuery: (query: TableQuery) => void;
  onQueryChange?: (query: TableQuery) => void;
  // Edit dialog
  edit: { kind: "add" | "edit"; row?: T } | null;
  setEdit: (edit: { kind: "add" | "edit"; row?: T } | null) => void;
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
  sourceRefresh,
  draft,
  setDraft,
  saveSettings,
  controlled,
  query,
  setLocalQuery,
  onQueryChange,
  edit,
  setEdit,
  onAdd,
  onEdit,
  deleting,
  setDeleting,
  onDelete,
  removeSelection,
}: TableDialogsProps<T>) {
  const tr = useAutoText();
  const fields = formFields ?? deriveFormFields(columns);

  return (
    <>
      <AutoDialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open) setDraft(null);
        }}
        title={tr("Table settings")}
        width={760}
        content={
          draft && (
            <SettingsPanel
              value={draft}
              columns={columns}
              onChange={setDraft}
            />
          )
        }
        onSubmit={() => {
          if (draft) {
            // Explicit Settings apply saves the full preset catalog in both
            // modes; in controlled mode the effective table query still only
            // changes when the parent accepts the proposed `onQueryChange`.
            saveSettings(draft);
            const next = {
              ...query,
              pageIndex: 0,
              sort: active(draft.sort),
              filter: active(draft.filter),
            };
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
          if (!open) setEdit(null);
        }}
        title={edit?.kind === "add" ? tr("Add record") : tr("Edit record")}
        fields={fields}
        defaultValue={edit?.row}
        // Only the add form resumes a draft. An edit draft would outlive the
        // record: closing with Cancel kept it, and reopening showed the stale
        // values instead of the current row.
        draftKey={edit?.kind === "add" ? `${id}:add:new` : undefined}
        showReset
        onSubmit={async (values) => {
          if (edit?.kind === "add") await onAdd?.(values);
          else if (edit?.row) await onEdit?.(edit.row, values);
          sourceRefresh();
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
          if (deleting) {
            await onDelete?.(deleting);
            removeSelection(deleting);
          }
          sourceRefresh();
        }}
      />
    </>
  );
}
