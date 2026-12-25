import { test, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, StrictMode, useState } from "react";
import { AutoForm, type AutoFormHandle } from "../src/components/AutoForm";
test("required validation, hidden fields, submit and reset", async () => {
  const submit = vi.fn();
  const user = userEvent.setup();
  const ref = createRef<AutoFormHandle<{ name: string; hidden: string }>>();
  render(
    <AutoForm
      ref={ref}
      fields={[
        { name: "name", label: "Name", required: true, defaultValue: "" },
        { name: "hidden", label: "Hidden", required: true, hidden: true },
      ]}
      onSubmit={submit}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Submit" }));
  expect(submit).not.toHaveBeenCalled();
  expect(await screen.findByText("Name is required")).toBeVisible();
  await user.type(screen.getByRole("textbox", { name: "Name" }), "Zhang San");
  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(submit).toHaveBeenCalled());
  await user.click(screen.getByRole("button", { name: "Reset" }));
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
});
test("controlled values update without echoing onChange", async () => {
  const onChange = vi.fn();
  const fields = [{ name: "name" as const, label: "Name" }];
  const { rerender } = render(
    <AutoForm fields={fields} value={{ name: "A" }} onChange={onChange} />,
  );
  rerender(
    <AutoForm fields={fields} value={{ name: "B" }} onChange={onChange} />,
  );
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("B"),
  );
  expect(onChange).not.toHaveBeenCalled();
});
test("select preserves falsy identity", async () => {
  const submit = vi.fn();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  const user = userEvent.setup();
  render(
    <AutoForm
      fields={[
        {
          name: "status",
          label: "Status",
          type: "select",
          options: [
            { value: false, label: "No" },
            { value: 0, label: "Zero" },
          ],
        },
      ]}
      onSubmit={submit}
    />,
  );
  await user.click(screen.getByRole("combobox", { name: "Status" }));
  await user.click(screen.getByRole("option", { name: "Zero" }));
  await user.click(screen.getByText("Submit"));
  await waitFor(() => expect(submit).toHaveBeenCalledWith({ status: 0 }));
});

test("controlled parent may reject an edit without changing its value reference", async () => {
  const u = userEvent.setup(),
    change = vi.fn();
  const ref = createRef<AutoFormHandle<{ name: string }>>();
  const value = { name: "accepted" };
  render(
    <AutoForm
      ref={ref}
      fields={[{ name: "name", label: "Name" }]}
      value={value}
      onChange={change}
    />,
  );
  await u.type(screen.getByLabelText("Name"), "x");
  expect(change).toHaveBeenCalledWith({ name: "acceptedx" });
  await waitFor(() =>
    expect(screen.getByLabelText("Name")).toHaveValue("accepted"),
  );
  expect(ref.current!.getValues()).toEqual(value);
});

test("controlled normalization preserves focus and subsequent typing", async () => {
  const { useState } = await import("react");
  function Harness() {
    const [value, setValue] = useState({ name: "" });
    return (
      <AutoForm
        fields={[{ name: "name", label: "Name" }]}
        value={value}
        onChange={(next) => setValue({ name: next.name.toUpperCase() })}
      />
    );
  }
  render(<Harness />);
  const u = userEvent.setup();
  await u.type(screen.getByLabelText("Name"), "abc");
  expect(screen.getByLabelText("Name")).toHaveValue("ABC");
  expect(screen.getByLabelText("Name")).toHaveFocus();
});

test("display items render cleanly and are skipped during validation and submit", async () => {
  const submit = vi.fn();
  const action = vi.fn();
  const user = userEvent.setup();
  render(
    <AutoForm<{ username: string }>
      fields={[
        { type: "title", label: "User Registration" },
        { type: "tip", content: "Please fill in your details below." },
        { type: "divider" },
        { name: "username", label: "Username", required: true },
        { type: "button", label: "Click Me", onAction: action },
      ]}
      onSubmit={submit}
    />,
  );
  expect(screen.getByText("User Registration")).toBeVisible();
  expect(screen.getByText("Please fill in your details below.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Click Me" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Click Me" }));
  expect(action).toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Submit" }));
  expect(submit).not.toHaveBeenCalled();
  expect(await screen.findByText("Username is required")).toBeVisible();

  await user.type(screen.getByRole("textbox", { name: "Username" }), "alice");
  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({ username: "alice" }),
  );
});

test("slot classNames and styles apply to form and fields", () => {
  const { container } = render(
    <AutoForm<{ email: string }>
      classNames={{
        form: "custom-form-root",
        grid: "custom-grid",
        submit: "custom-submit-btn",
        input: "custom-global-input",
      }}
      styles={{
        form: { padding: "20px" },
      }}
      fields={[
        {
          name: "email",
          label: "Email Address",
          classNames: {
            root: "email-field-root",
            input: "email-specific-input",
            label: "email-custom-label",
          },
        },
      ]}
    />,
  );

  const formEl = container.querySelector("form");
  expect(formEl).toHaveClass("custom-form-root");
  expect(formEl).toHaveStyle({ padding: "20px" });

  const gridEl = container.querySelector(".auto-form-grid");
  expect(gridEl).toHaveClass("custom-grid");

  const submitBtn = screen.getByRole("button", { name: "Submit" });
  expect(submitBtn).toHaveClass("custom-submit-btn");

  const inputEl = screen.getByLabelText("Email Address");
  expect(inputEl).toHaveClass("custom-global-input");
  expect(inputEl).toHaveClass("email-specific-input");

  const labelEl = container.querySelector("label");
  expect(labelEl).toHaveClass("email-custom-label");
});

test("virtual-select and virtual choice field render and update form value", async () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(220);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  const submit = vi.fn();
  const user = userEvent.setup();
  render(
    <AutoForm<{ role: string; tag: string }>
      fields={[
        {
          name: "role",
          label: "Role",
          type: "virtual-select",
          options: [
            { value: "admin", label: "Admin Role" },
            { value: "user", label: "User Role" },
          ],
        },
        {
          name: "tag",
          label: "Tag",
          type: "select",
          virtual: true,
          options: [
            { value: "frontend", label: "Frontend" },
            { value: "backend", label: "Backend" },
          ],
        },
      ]}
      onSubmit={submit}
    />,
  );

  const roleButton = screen.getByLabelText("Role");
  await user.click(roleButton);
  await user.click(screen.getByText("Admin Role"));

  const tagButton = screen.getByLabelText("Tag");
  await user.click(tagButton);
  await user.click(screen.getByText("Backend"));

  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({ role: "admin", tag: "backend" }),
  );
});

test("form drafts survive remounts without being overwritten by controlled initial values", async () => {
  const user = userEvent.setup();
  const fields = [{ name: "name", label: "Name" }] as const;
  function ControlledForm() {
    const [value, setValue] = useState({ name: "server" });
    return (
      <AutoForm<{ name: string }>
        fields={fields}
        value={value}
        onChange={setValue}
        draftKey="controlled-profile"
      />
    );
  }
  const first = render(<ControlledForm />);
  await user.clear(screen.getByRole("textbox", { name: "Name" }));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "draft");
  first.unmount();
  render(<ControlledForm />);
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("draft");
});

test("form draft versions are isolated and successful submit clears the draft", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const first = render(
    <AutoForm fields={fields} draftKey="versioned-profile" draftVersion={1} />,
  );
  await user.type(screen.getByRole("textbox", { name: "Name" }), "old");
  first.unmount();
  const second = render(
    <AutoForm
      fields={fields}
      draftKey="versioned-profile"
      draftVersion={2}
      onSubmit={onSubmit}
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
  await user.type(screen.getByRole("textbox", { name: "Name" }), "new");
  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  second.unmount();
  render(
    <AutoForm fields={fields} draftKey="versioned-profile" draftVersion={2} />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
});

test("reset clears a form draft instead of restoring it on remount", async () => {
  const user = userEvent.setup();
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const first = render(<AutoForm fields={fields} draftKey="reset-profile" />);
  await user.type(screen.getByRole("textbox", { name: "Name" }), "draft");
  await user.click(screen.getByRole("button", { name: "Reset" }));
  first.unmount();
  render(<AutoForm fields={fields} draftKey="reset-profile" />);
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
});

test("editing after an unchanged reset starts a new draft", async () => {
  const user = userEvent.setup();
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const first = render(
    <AutoForm fields={fields} draftKey="reset-then-edit-profile" />,
  );
  await user.click(screen.getByRole("button", { name: "Reset" }));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "next");
  first.unmount();
  render(<AutoForm fields={fields} draftKey="reset-then-edit-profile" />);
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("next");
});

test("controlled drafts survive StrictMode and reach the owner exactly once", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const fields = [{ name: "name", label: "Name" }] as const;
  function ControlledForm() {
    const [value, setValue] = useState({ name: "server" });
    return (
      <AutoForm<{ name: string }>
        fields={fields}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
        draftKey="strict-profile"
      />
    );
  }
  const first = render(<ControlledForm />);
  await user.clear(screen.getByRole("textbox", { name: "Name" }));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "draft");
  first.unmount();
  onChange.mockClear();
  render(
    <StrictMode>
      <ControlledForm />
    </StrictMode>,
  );
  const input = screen.getByRole("textbox", { name: "Name" });
  expect(input).toHaveValue("draft");
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenLastCalledWith({ name: "draft" });
  // Live edits keep flowing to the owner without snapping back to the opening value.
  await user.type(input, "!");
  expect(input).toHaveValue("draft!");
  expect(onChange).toHaveBeenLastCalledWith({ name: "draft!" });
});

test("forms that were never edited write no draft", () => {
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const first = render(
    <AutoForm
      fields={fields}
      defaultValue={{ name: "OLD" }}
      draftKey="untouched-uncontrolled"
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("OLD");
  first.unmount();
  expect(
    sessionStorage.getItem("auto:form-draft:untouched-uncontrolled"),
  ).toBeNull();
  const second = render(
    <AutoForm
      fields={fields}
      defaultValue={{ name: "NEW" }}
      draftKey="untouched-uncontrolled"
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("NEW");
  second.unmount();

  const controlled = render(
    <AutoForm
      fields={fields}
      value={{ name: "alice" }}
      onChange={() => {}}
      draftKey="untouched-controlled"
    />,
  );
  controlled.unmount();
  render(
    <AutoForm
      fields={fields}
      value={{ name: "bob" }}
      onChange={() => {}}
      draftKey="untouched-controlled"
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("bob");
});

test("reverting to clean values removes the draft", async () => {
  const user = userEvent.setup();
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const key = "auto:form-draft:revert-profile";
  const first = render(<AutoForm fields={fields} draftKey="revert-profile" />);
  await user.type(screen.getByRole("textbox", { name: "Name" }), "x");
  expect(sessionStorage.getItem(key)).not.toBeNull();
  await user.clear(screen.getByRole("textbox", { name: "Name" }));
  expect(sessionStorage.getItem(key)).toBeNull();
  first.unmount();
  render(<AutoForm fields={fields} draftKey="revert-profile" />);
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
});

test("a controlled owner pushing a new value after a restore replaces the draft", async () => {
  const user = userEvent.setup();
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const key = "auto:form-draft:owner-wins";
  const first = render(<AutoForm fields={fields} draftKey="owner-wins" />);
  await user.type(screen.getByRole("textbox", { name: "Name" }), "draft");
  first.unmount();
  // The owner ignores onChange: the restored draft stays until it re-renders.
  const second = render(
    <AutoForm
      fields={fields}
      value={{ name: "server" }}
      onChange={() => {}}
      draftKey="owner-wins"
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("draft");
  second.rerender(
    <AutoForm
      fields={fields}
      value={{ name: "server-2" }}
      onChange={() => {}}
      draftKey="owner-wins"
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("server-2");
  expect(sessionStorage.getItem(key)).toBeNull();
  second.unmount();
  render(
    <AutoForm
      fields={fields}
      value={{ name: "server-3" }}
      onChange={() => {}}
      draftKey="owner-wins"
    />,
  );
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("server-3");
});

test("changing draftKey in place warns RAC-FORM-DRAFT-KEY and keeps the opening key", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const user = userEvent.setup();
  const fields = [{ name: "name", label: "Name", defaultValue: "" }] as const;
  const { rerender } = render(<AutoForm fields={fields} draftKey="record-1" />);
  rerender(<AutoForm fields={fields} draftKey="record-2" />);
  expect(warn.mock.calls.flat().join("\n")).toContain("RAC-FORM-DRAFT-KEY");
  warn.mockRestore();
  await user.type(screen.getByRole("textbox", { name: "Name" }), "edit");
  expect(sessionStorage.getItem("auto:form-draft:record-1")).not.toBeNull();
  expect(sessionStorage.getItem("auto:form-draft:record-2")).toBeNull();
});
