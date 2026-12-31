import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AutoForm, type Field, type TipComponent } from "../src";

test("edits render affected controls, preserve the complete snapshot and update dynamic fields", () => {
  type Row = {
    source: string;
    derived: string;
    other: string;
    dynamic: string;
  };
  const renders = vi.fn();
  const Probe: TipComponent = ({ content, children }) => {
    renders(content);
    return children;
  };
  const fields: Field<Row>[] = [
    {
      name: "source",
      label: "Source",
      tip: "source",
      onChange: (_, v) => ({ derived: v.source + "!" }),
    },
    { name: "derived", label: "Derived", tip: "derived" },
    { name: "other", label: "Other", tip: "other" },
    {
      name: "dynamic",
      label: "Dynamic",
      tip: "dynamic",
      render: ({ values }) => <output>{values.source + values.other}</output>,
    },
  ];
  const changed = vi.fn();
  render(
    <AutoForm
      fields={fields}
      defaultValue={{ source: "A", other: "B" }}
      tipComponent={Probe}
      onChange={changed}
    />,
  );
  renders.mockClear();
  fireEvent.change(screen.getByLabelText(/^Source/), {
    target: { value: "C" },
  });
  expect(screen.getByLabelText(/^Derived/)).toHaveValue("C!");
  expect(screen.getByText("CB")).toBeVisible();
  expect(changed).toHaveBeenLastCalledWith({
    source: "C",
    derived: "C!",
    other: "B",
  });
  expect(renders).not.toHaveBeenCalledWith("other");
  fireEvent.change(screen.getByLabelText(/^Other/), { target: { value: "D" } });
  expect(screen.getByText("CD")).toBeVisible();
});

test("auto width remeasures on visibility changes but skips ordinary typing", () => {
  render(
    <AutoForm<{ name: string; extra: string }>
      labelPosition="left"
      fields={[
        { name: "name", label: "Name" },
        { name: "extra", label: "Extra", hidden: (v) => v.name !== "show" },
      ]}
    />,
  );
  const measure = vi.spyOn(document, "createRange");
  try {
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "a" } });
    expect(measure).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "show" },
    });
    expect(screen.getByLabelText("Extra")).toBeVisible();
    expect(measure).toHaveBeenCalled();
  } finally {
    measure.mockRestore();
  }
});

test("dynamic choices and disabled state track edits and reset while handlers stay current", () => {
  type Row = { region: string; city: string; note: string };
  const fields: Field<Row>[] = [
    { name: "region", label: "Region", defaultValue: "North" },
    {
      name: "city",
      label: "City",
      type: "select",
      defaultValue: "x",
      options: (v) => [{ value: "x", label: v.region + " City" }],
    },
    { name: "note", label: "Note", disabled: (v) => v.region === "South" },
  ];
  const original = vi.fn(),
    latest = vi.fn();
  const view = render(<AutoForm fields={fields} onChange={original} />);
  expect(screen.getByText("North City")).toBeVisible();
  view.rerender(<AutoForm fields={fields} onChange={latest} />);
  fireEvent.change(screen.getByLabelText("Region"), {
    target: { value: "South" },
  });
  expect(original).not.toHaveBeenCalled();
  expect(latest).toHaveBeenLastCalledWith({ region: "South", city: "x" });
  expect(screen.getByText("South City")).toBeVisible();
  expect(screen.getByLabelText("Note")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(screen.getByText("North City")).toBeVisible();
  expect(screen.getByLabelText("Note")).toBeEnabled();
});
