import { expect, test } from "@playwright/test";
import { bridgePageId, command } from "./helpers/rac-bridge";

test("layout distinguishes overflow and obstruction from scrolling and partial coverage", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await page.goto("/");
  const pageId = await bridgePageId(page);
  await page.evaluate(() => {
    for (const child of document.body.children)
      child.setAttribute("hidden", "");
    document.body.style.cssText = "margin:0;display:block;overflow:visible";
    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <style>
        body > [hidden] {display:none!important}
        #fixture button { width:100px;height:40px;display:block;margin:0 }
        #fixture div { position:relative }
        #fixture i { position:absolute; inset:0; background:black }
      </style>
      <section id="fixture" style="position:absolute;top:0;left:0;width:440px">
        <div><button data-testid="blocked">private-text</button><i data-testid="cover"></i></div>
        <div><button>partial</button><i style="left:40px;width:20px"></i></div>
        <div style="width:120px;overflow:auto"><div style="width:800px">
          <button><span>child</span></button><button style="margin-left:600px">scroll</button>
        </div></div>
        <div><button disabled>disabled</button><i></i></div>
        <input value="private-value">
      </section>`,
    );
  });
  const layout = async () => {
    const response = await command(request, pageId, "layout");
    expect(response.status).toBe(200);
    expect(JSON.stringify(response.json.data)).not.toMatch(
      /private-text|private-value/,
    );
    return response.json.data;
  };
  expect(await layout()).toMatchObject({
    viewport: { width: 375 },
    overflowX: 65,
    checked: 4,
    blocked: [
      {
        testid: "blocked",
        ref: expect.any(String),
        centerHit: { testid: "cover" },
      },
    ],
  });
  await page.setViewportSize({ width: 900, height: 720 });
  await page.getByTestId("cover").evaluate((el) => el.remove());
  expect(await layout()).toMatchObject({
    viewport: { width: 900 },
    overflowX: 0,
    checked: 4,
    blocked: [],
  });
});

test("layout checks the live form without moving the viewport", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const pageId = await bridgePageId(page);
  await command(request, pageId, "goto", { target: "form:rac" });
  await expect(page.getByTestId("rac-form-json")).toContainText("Atlas");
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    const before = await page.evaluate(() => [window.scrollX, window.scrollY]);
    const result = await command(request, pageId, "layout");
    expect((result.json.data as { checked: number }).checked).toBeGreaterThan(0);
    expect(result.json.data).toMatchObject({ overflowX: 0, blocked: [] });
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual(
      before,
    );
  }
});
