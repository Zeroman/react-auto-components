import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AutoForm, AutoSwitch } from "../src";

test("AutoSwitch toggles uncontrolled state and emits onChange", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<AutoSwitch aria-label="Notifications" onChange={onChange} />);

  const sw = screen.getByRole("switch", { name: "Notifications" });
  expect(sw).not.toBeChecked();
  expect(sw).toHaveAttribute("aria-checked", "false");

  await user.click(sw);
  expect(sw).toBeChecked();
  expect(onChange).toHaveBeenCalledWith(true);

  await user.click(sw);
  expect(sw).not.toBeChecked();
  expect(onChange).toHaveBeenLastCalledWith(false);
});

test("AutoSwitch respects controlled checked state, disabled, and loading", async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const { rerender } = render(
    <AutoSwitch aria-label="Sync" checked={false} onChange={onChange} />,
  );

  const sw = screen.getByRole("switch", { name: "Sync" });
  await user.click(sw);
  expect(onChange).toHaveBeenCalledWith(true);
  expect(sw).not.toBeChecked();

  rerender(
    <AutoSwitch
      aria-label="Sync"
      checked={true}
      loading
      onChange={onChange}
    />,
  );
  expect(sw).toBeChecked();
  expect(sw).toBeDisabled();
  expect(sw).toHaveAttribute("aria-busy", "true");
  await user.click(sw);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test("AutoSwitch renders checkedLabel/uncheckedLabel and children label", async () => {
  const user = userEvent.setup();
  render(
    <AutoSwitch defaultChecked={false} checkedLabel="ON" uncheckedLabel="OFF">
      Dark mode
    </AutoSwitch>,
  );

  const sw = screen.getByRole("switch", { name: "Dark mode" });
  expect(sw).toHaveTextContent("OFF");
  await user.click(screen.getByText("Dark mode"));
  expect(sw).toBeChecked();
  expect(sw).toHaveTextContent("ON");
});

test("AutoForm switch field uses AutoSwitch and forwards checkedLabel/uncheckedLabel", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <AutoForm<{ enabled: boolean }>
      fields={[
        {
          name: "enabled",
          label: "Enabled",
          type: "switch",
          checkedLabel: "Yes",
          uncheckedLabel: "No",
        },
      ]}
      defaultValue={{ enabled: false }}
      onSubmit={onSubmit}
    />,
  );

  const sw = screen.getByRole("switch", { name: "Enabled" });
  expect(sw).toHaveClass("auto-switch");
  expect(sw).toHaveTextContent("No");
  await user.click(sw);
  expect(sw).toBeChecked();
  expect(sw).toHaveTextContent("Yes");

  await user.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ enabled: true }));
});
