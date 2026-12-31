import { render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AutoForm, AutoSearch } from "../src";
import { createPageDriver } from "../packages/devtools/src/page";

test.each([AutoForm, AutoSearch])(
  "describe reads current field diagnostics without exposing hidden fields or values (%s)",
  async (Component) => {
    using _rects = vi
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue({ length: 1 } as DOMRectList);
    const driver = createPageDriver();
    const ui = (max: number) => (
      <Component<{ amount: number; privateField: number }>
        fields={[
          {
            name: "privateField",
            type: "integer",
            hidden: true,
            min: 5,
            max: 1,
          },
          { name: "amount", type: "integer", min: 3, max },
        ]}
        onSearch={vi.fn()}
        defaultValue={{ amount: 987654 }}
      />
    );
    const view = render(ui(2));
    const describeForm = async () => {
      const { components } = (await driver.execute("components")) as {
        components: { ref: string }[];
      };
      expect(components).toHaveLength(1);
      return (await driver.execute("describe", {
        component: components[0].ref,
      })) as { diagnostics: unknown[] };
    };
    const result = await describeForm();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: "RAC-FIELD-BOUNDS",
        name: "amount",
        index: 0,
        fix: expect.any(String),
      }),
    ]);
    expect(JSON.stringify(result)).not.toMatch(/privateField|987654/);
    view.rerender(ui(8));
    expect((await describeForm()).diagnostics).toEqual([]);
  },
);

test("audit groups errors before warnings, counts searches once and returns usable refs", async () => {
  using _rects = vi
    .spyOn(Element.prototype, "getClientRects")
    .mockReturnValue({ length: 1 } as DOMRectList);
  const driver = createPageDriver();
  expect(await driver.execute("audit")).toEqual({
    checked: 0,
    unavailable: [],
    errors: 0,
    warnings: 0,
    diagnostics: [],
  });
  using _warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  render(
    <>
      <AutoForm<{ city: string }>
        fields={[{ name: "city", type: "select", options: [] }]}
        defaultValue={{ city: "private-city" }}
      />
      <AutoSearch<{ amount: number }>
        fields={[{ name: "amount", type: "integer", min: 10, max: 1 }]}
        onSearch={vi.fn()}
      />
      <form className="auto-form" id="legacy" />
      <form className="auto-form" hidden id="hidden" />
    </>,
  );
  const audit = (await driver.execute("audit")) as {
    diagnostics: { component: { ref: string } }[];
  };
  expect(audit).toMatchObject({
    checked: 2,
    unavailable: [{ id: "legacy" }],
    errors: 1,
    warnings: 1,
    diagnostics: [
      { component: { type: "AutoSearch" }, code: "RAC-FIELD-BOUNDS" },
      { component: { type: "AutoForm" }, code: "RAC-FIELD-OPTIONS" },
    ],
  });
  expect(JSON.stringify(audit)).not.toContain("private-city");
  expect(
    await driver.execute("describe", {
      component: audit.diagnostics[0].component.ref,
    }),
  ).toMatchObject({
    type: "AutoSearch",
    diagnostics: [{ name: "amount" }],
  });
});
