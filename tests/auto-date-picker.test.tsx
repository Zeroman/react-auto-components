import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AutoDatePicker, AutoDialog, AutoForm } from "../src";

test("AutoDatePicker opens calendar on click, picks a date, and clears", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(
    <AutoDatePicker
      aria-label="Start date"
      defaultValue="2026-09-10"
      onChange={onChange}
    />,
  );

  // Lazy popup: no calendar grid in DOM while closed
  expect(screen.queryByRole("grid")).toBeNull();

  const input = screen.getByLabelText("Start date");
  expect(input).toHaveValue("2026-09-10");

  await user.click(input);
  expect(screen.getByRole("grid")).toBeVisible();

  await user.click(screen.getByRole("gridcell", { name: "15" }));
  expect(onChange).toHaveBeenCalledWith("2026-09-15");
  expect(input).toHaveValue("2026-09-15");
  expect(screen.queryByRole("grid")).toBeNull();

  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(onChange).toHaveBeenLastCalledWith(null);
  expect(input).toHaveValue("");
});

test("AutoDatePicker supports range selection, min/max, and disabledDate", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(
    <AutoDatePicker
      range
      aria-label="Period"
      defaultValue={["2026-09-10", "2026-09-12"]}
      min="2026-09-05"
      max="2026-09-25"
      disabledDate={(d) => d.getDate() === 18}
      onChange={onChange}
    />,
  );

  const startInput = screen.getByLabelText("Period start");
  const endInput = screen.getByLabelText("Period end");
  expect(startInput).toHaveValue("2026-09-10");
  expect(endInput).toHaveValue("2026-09-12");

  const inMonthCell = (day: string) =>
    screen
      .getAllByRole("gridcell", { name: day })
      .find((el) => !el.hasAttribute("data-outside"))!;

  await user.click(startInput);
  expect(inMonthCell("3")).toBeDisabled();
  expect(inMonthCell("18")).toBeDisabled();
  expect(inMonthCell("28")).toBeDisabled();

  await user.click(inMonthCell("8"));
  await user.click(inMonthCell("20"));
  expect(onChange).toHaveBeenLastCalledWith(["2026-09-08", "2026-09-20"]);
  expect(startInput).toHaveValue("2026-09-08");
  expect(endInput).toHaveValue("2026-09-20");
});

test("AutoDatePicker supports showTime and timestamp dateValue", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const initialTs = new Date(2026, 8, 10, 9, 30).getTime();

  render(
    <AutoDatePicker
      showTime
      dateValue="timestamp"
      aria-label="Meeting"
      defaultValue={initialTs}
      onChange={onChange}
    />,
  );

  const input = screen.getByLabelText("Meeting");
  expect(input).toHaveValue("2026-09-10 09:30");

  await user.click(input);
  await user.selectOptions(screen.getByLabelText("Hour"), "14");
  await user.selectOptions(screen.getByLabelText("Minute"), "45");
  const expectedTs = new Date(2026, 8, 10, 14, 45).getTime();
  expect(onChange).toHaveBeenLastCalledWith(expectedTs);
  await user.click(screen.getByRole("button", { name: "OK" }));
  expect(screen.queryByRole("grid")).toBeNull();
});

test("AutoForm date, datetime, and daterange fields integrate AutoDatePicker", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <AutoForm<{
      day: string;
      at: string;
      window: [string, string];
    }>
      fields={[
        { name: "day", label: "Day", type: "date" },
        { name: "at", label: "At", type: "datetime" },
        {
          name: "window",
          label: "Window",
          type: "daterange",
          shortcuts: [
            {
              label: "Q4",
              value: () => ["2026-10-01", "2026-12-31"],
            },
          ],
        },
      ]}
      defaultValue={{
        day: "2026-09-01",
        at: "2026-09-01T08:00",
        window: ["2026-09-01", "2026-09-07"],
      }}
      onSubmit={onSubmit}
    />,
  );

  await user.click(screen.getByLabelText("Window start"));
  await user.click(screen.getByRole("button", { name: "Q4" }));
  expect(screen.getByLabelText("Window start")).toHaveValue("2026-10-01");
  expect(screen.getByLabelText("Window end")).toHaveValue("2026-12-31");

  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith({
      day: "2026-09-01",
      at: "2026-09-01T08:00",
      window: ["2026-10-01", "2026-12-31"],
    }),
  );
});

// Radix sets `pointer-events: none` on <body> and traps focus while a modal
// dialog is open, so a calendar mounted outside the dialog cannot be used.
test("AutoDatePicker calendar is clickable and keeps focus inside AutoDialog", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <AutoDialog<{ at: string }>
      open
      onOpenChange={onOpenChange}
      title="Edit"
      fields={[{ name: "at", label: "At", type: "datetime" }]}
      defaultValue={{ at: "2026-09-01T08:00" }}
      onSubmit={onSubmit}
    />,
  );

  await user.click(screen.getByLabelText("At"));
  const calendar = screen.getByRole("dialog", { name: "Choose date" });
  expect(screen.getByTestId("rac-dialog")).toContainElement(calendar);

  await user.click(within(calendar).getByRole("gridcell", { name: "15" }));
  const hour = within(calendar).getByLabelText("Hour");
  await user.selectOptions(hour, "14");
  expect(hour).toHaveFocus();
  await user.click(within(calendar).getByRole("button", { name: "OK" }));

  expect(screen.getByLabelText("At")).toHaveValue("2026-09-15 14:00");
  expect(onOpenChange).not.toHaveBeenCalled();
  await user.click(screen.getByTestId("rac-ok"));
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith({ at: "2026-09-15T14:00" }),
  );
});

// Native <dialog> content is drawn in the top layer, above anything on <body>.
test("AutoDatePicker mounts its calendar inside a native dialog", async () => {
  const user = userEvent.setup();
  render(
    <dialog open>
      <AutoDatePicker aria-label="Day" />
    </dialog>,
  );
  await user.click(screen.getByLabelText("Day"));
  expect(document.querySelector("dialog")).toContainElement(
    document.querySelector<HTMLElement>(".auto-date-popover"),
  );
});

test("AutoDatePicker renders 500 closed instances without mounting calendar DOM or lagging", () => {
  const start = performance.now();
  const { container } = render(
    <div>
      {Array.from({ length: 500 }, (_, i) => (
        <AutoDatePicker
          key={i}
          aria-label={`Date ${i}`}
          defaultValue="2026-09-01"
        />
      ))}
    </div>,
  );
  const elapsed = performance.now() - start;

  expect(container.querySelectorAll(".auto-date")).toHaveLength(500);
  // Zero calendar popovers / grids mounted while closed
  expect(document.querySelectorAll(".auto-date-popover")).toHaveLength(0);
  expect(screen.queryByRole("grid")).toBeNull();
  // Keep 500-instance mount fast even in jsdom
  expect(elapsed).toBeLessThan(1500);
});
