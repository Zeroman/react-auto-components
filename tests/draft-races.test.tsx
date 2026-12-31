import { createRef } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { test, expect, vi } from "vitest";
import { AutoForm, type AutoFormHandle, AutoDialog, AutoTable } from "../src";

const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
function request() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const pending = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const submit = vi.fn(() => pending);
  return {
    submit,
    finish: async (ok: boolean) =>
      act(async () => {
        if (ok) resolve();
        else reject(new Error("not saved"));
        await pending.catch(() => {});
      }),
  };
}
function edit(name: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
    target: { value: name },
  });
}
async function start(id: string, req: ReturnType<typeof request>) {
  fireEvent.click(screen.getByTestId(id));
  await waitFor(() => expect(req.submit).toHaveBeenCalledOnce());
}

// Two in-flight operations give eight distinct schedules. Keep each one
// individually reproducible in Vitest instead of racing real timers.
function* completionPairs() {
  for (const olderFirst of [true, false])
    for (const oldOK of [true, false])
      for (const newOK of [true, false]) {
        const label = `older first=${olderFirst}, old accepted=${oldOK}, new accepted=${newOK}`;
        yield {
          label,
          newOK,
          async finish(
            older: ReturnType<typeof request>,
            newer: ReturnType<typeof request>,
            checkPending: () => void,
          ) {
            if (olderFirst) {
              await older.finish(oldOK);
              checkPending();
            }
            await newer.finish(newOK);
            if (!olderFirst) await older.finish(oldOK);
          },
        };
      }
}
for (const { label, newOK, finish } of completionPairs()) {
  for (const storage of ["session", "local"] as const) {
    const key = storage + "-" + label;
    test(`reopened form: ${key}`, async () => {
      const older = request(),
        newer = request();
      const open = (req: ReturnType<typeof request>) =>
        render(
          <AutoForm
            fields={fields}
            draftKey={key}
            draftStorage={storage}
            onSubmit={req.submit}
          />,
        );
      const first = open(older);
      edit("A");
      await start("rac-submit", older);
      first.unmount();
      const second = open(newer);
      edit("B");
      await start("rac-submit", newer);
      await finish(older, newer, () => {
        const store = storage === "local" ? localStorage : sessionStorage;
        expect(
          JSON.parse(store.getItem("auto:form-draft:" + key)!),
        ).toMatchObject({ values: { name: "B" } });
      });
      second.unmount();
      open(request());
      expect(screen.getByRole("textbox")).toHaveValue(newOK ? "" : "B");
    });
  }
  for (const kind of ["dialog", "table"] as const) {
    test(`reopened ${kind}: ${label}`, async () => {
      const key =
        kind === "table" ? "auto:draft:race:add:new" : "auto:draft:race";
      const open = (req: ReturnType<typeof request>) => {
        if (kind === "dialog")
          return render(
            <AutoDialog<{ name: string }>
              title="Record"
              open
              onOpenChange={() => {}}
              fields={fields}
              draftKey="race"
              onSubmit={req.submit}
            />,
          );
        const view = render(
          <AutoTable
            id="race"
            data={[{ id: 1, name: "original" }]}
            rowKey="id"
            columns={[{ key: "name", label: "Name" }]}
            onAdd={req.submit}
            virtual={false}
          />,
        );
        fireEvent.click(screen.getByTestId("rac-add"));
        return view;
      };
      const older = request(),
        newer = request();
      localStorage.setItem(key, JSON.stringify({ name: "A" }));
      const first = open(older);
      await start("rac-ok", older);
      first.unmount();
      const saved = JSON.stringify({ name: "B" });
      localStorage.setItem(key, saved);
      open(newer);
      expect(screen.getByRole("textbox")).toHaveValue("B");
      await start("rac-ok", newer);
      await finish(older, newer, () =>
        expect(localStorage.getItem(key)).toBe(saved),
      );
      expect(localStorage.getItem(key)).toBe(newOK ? null : saved);
    });
  }
}
test("a pending submit cannot clear a later imperative edit", async () => {
  const ref = createRef<AutoFormHandle<{ name: string }>>();
  const req = request();
  const form = render(
    <AutoForm
      ref={ref}
      fields={fields}
      draftKey="imperative"
      onSubmit={req.submit}
    />,
  );
  edit("A");
  await start("rac-submit", req);
  act(() => ref.current!.setValue("name", "B"));
  await req.finish(true);
  form.unmount();
  render(<AutoForm fields={fields} draftKey="imperative" />);
  expect(screen.getByRole("textbox")).toHaveValue("B");
});

test.each(["form", "dialog", "table"])(
  "%s preserves another writer's draft during submit",
  async (kind) => {
    const req = request();
    const key =
      kind === "form"
        ? "auto:form-draft:shared"
        : kind === "dialog"
          ? "auto:draft:shared"
          : "auto:draft:shared:add:new";
    if (kind === "form")
      render(
        <AutoForm
          fields={fields}
          draftStorage="local"
          draftKey="shared"
          onSubmit={req.submit}
        />,
      );
    if (kind === "dialog")
      render(
        <AutoDialog<{ name: string }>
          open
          onOpenChange={() => {}}
          title="Add"
          fields={fields}
          draftKey="shared"
          onSubmit={req.submit}
        />,
      );
    if (kind === "table") {
      render(
        <AutoTable
          id="shared"
          data={[{ id: 1, name: "original" }]}
          rowKey="id"
          columns={[{ key: "name", label: "Name" }]}
          onAdd={req.submit}
          virtual={false}
        />,
      );
      fireEvent.click(screen.getByTestId("rac-add"));
    }
    edit("A");
    await start(kind === "form" ? "rac-submit" : "rac-ok", req);
    const next = JSON.stringify(
      kind === "form" ? { version: 1, values: { name: "B" } } : { name: "B" },
    );
    localStorage.setItem(key, next);
    await req.finish(true);
    expect(localStorage.getItem(key)).toBe(next);
  },
);

test("dialog cleanup checks the stored draft after asynchronous beforeClose", async () => {
  const gate = request();
  const key = "auto:draft:close-gate";
  const closed = vi.fn();
  localStorage.setItem(key, JSON.stringify({ name: "A" }));
  render(
    <AutoDialog<{ name: string }>
      open
      onOpenChange={closed}
      title="Edit"
      draftKey="close-gate"
      fields={fields}
      beforeClose={async () => {
        await gate.submit();
        return true;
      }}
    />,
  );
  expect(screen.getByRole("textbox")).toHaveValue("A");
  await start("rac-ok", gate);
  const next = JSON.stringify({ name: "B" });
  localStorage.setItem(key, next);
  await gate.finish(true);
  expect(closed).toHaveBeenCalledWith(false);
  expect(localStorage.getItem(key)).toBe(next);
});

test("a new schema version survives a late completion even with identical values", async () => {
  const req = request();
  const first = render(
    <AutoForm
      fields={fields}
      draftKey="schema"
      draftVersion={1}
      onSubmit={req.submit}
    />,
  );
  edit("identical");
  await start("rac-submit", req);
  first.unmount();
  const second = render(
    <AutoForm fields={fields} draftKey="schema" draftVersion={2} />,
  );
  edit("identical");
  await req.finish(true);
  second.unmount();
  render(<AutoForm fields={fields} draftKey="schema" draftVersion={2} />);
  expect(screen.getByRole("textbox")).toHaveValue("identical");
});

test("accepted submit can still clear an unchanged draft after navigation", async () => {
  const req = request();
  const first = render(
    <AutoForm fields={fields} draftKey="navigate" onSubmit={req.submit} />,
  );
  edit("done");
  await start("rac-submit", req);
  first.unmount();
  await req.finish(true);
  expect(sessionStorage.getItem("auto:form-draft:navigate")).toBeNull();
});
