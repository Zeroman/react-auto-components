import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AutoDialog,
  AutoForm,
  type Field,
} from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

type Values = { choice: number | boolean; tags: string[] };
const fields: Field<Values>[] = [
  {
    name: "choice",
    type: "auto-select",
    label: "Choice",
    options: [
      { value: 0, label: "Zero", group: "Numbers" },
      { value: false, label: "No", group: "Flags" },
    ],
    required: true,
    tip: "Choose a value",
  },
  {
    name: "tags",
    type: "virtual-select",
    label: "Tags",
    multiple: true,
    options: [
      { value: "a", label: "Alpha", group: "Tags" },
      { value: "b", label: "Beta", group: "Tags" },
    ],
  },
];
const initial: Values = { choice: 0, tags: ["a"] };

function Fixture() {
  const [submitted, setSubmitted] = useState<Values | null>(null);
  const [dialogSubmitted, setDialogSubmitted] = useState<Values | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const nativeDialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <AutoForm
        fields={fields}
        defaultValue={initial}
        onSubmit={setSubmitted}
      />
      <output data-testid="submitted">{JSON.stringify(submitted)}</output>
      <button type="button" onClick={() => setDialogOpen(true)}>
        Open managed dialog
      </button>
      <AutoDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Managed edit"
        fields={fields}
        defaultValue={initial}
        onSubmit={setDialogSubmitted}
      />
      <output data-testid="dialog-submitted">
        {JSON.stringify(dialogSubmitted)}
      </output>
      <button type="button" onClick={() => nativeDialog.current?.showModal()}>
        Open native dialog
      </button>
      <dialog ref={nativeDialog} aria-label="Native edit">
        <AutoForm<Values>
          fields={[
            {
              name: "choice",
              type: "virtual-select",
              label: "Choice",
              options: [
                { value: 0, label: "Zero" },
                { value: false, label: "No" },
              ],
            },
          ]}
          defaultValue={initial}
        />
      </dialog>
      <div data-auto-theme="dark" data-testid="dark-form">
        <AutoForm fields={fields} defaultValue={initial} />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
