import { expect, test, type Page } from "@playwright/test";

/**
 * Server-driven guided demo against the real bridge: the Start button only
 * dispatches rac:demo-request; every inspect/fill/click is executed by the
 * devtools server over the pinned page connection. Completion of the full
 * form/search scenarios takes ~39s/~54s (3.5s guidance + >=3s holds).
 */

const COMPLETE_TIMEOUT = 70000;

async function bridgeReady(page: Page) {
  // The start button only renders once the demo client answered its first
  // status poll with the server's available scenarios.
  await expect(page.getByTestId("rac-demo-start")).toBeVisible({
    timeout: 20000,
  });
}

async function startDemo(page: Page) {
  await bridgeReady(page);
  await page.getByTestId("rac-demo-start").click();
  await expect(page.getByTestId("rac-demo-overlay")).toBeVisible();
}

test("form guided demo runs the real scenario and stops physical input while locked", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/#/form:rac");
  await expect(page.getByTestId("rac-form-preview")).toContainText("Atlas");
  await startDemo(page);

  // The overlay locks physical input: a trusted click and typing on the
  // underlying name field must not change the controlled value.
  const hint = page.getByTestId("rac-demo-hint");
  await expect(hint).toBeVisible();
  const nameField = page.getByLabel("Project name");
  await nameField.click({ position: { x: 6, y: 8 } });
  await expect(nameField).not.toBeFocused();
  // Stop retains keyboard focus. Space intentionally activates that button,
  // so ordinary text here has no spaces; cancellation is covered below.
  await page.keyboard.type("TypedByHand");
  await expect(nameField).toHaveValue("Atlas");
  await expect(page.getByTestId("rac-form-preview")).toContainText("Atlas");

  // The server drives the real demo to completion.
  await expect(page.getByTestId("rac-demo-state")).toHaveText(
    "Demonstration complete.",
    { timeout: COMPLETE_TIMEOUT },
  );
  await expect(page.getByTestId("rac-demo-overlay")).toBeHidden();

  // Every step landed in the live preview, JSON and submitted record.
  await expect(page.getByTestId("rac-form-preview")).toContainText(
    "Nebula / 星云计划",
  );
  await expect(page.getByTestId("rac-form-preview")).toContainText("4800");
  await expect(page.getByTestId("rac-form-preview")).toContainText("RAC-2026");
  await expect(page.getByTestId("rac-form-json")).toContainText(
    '"name": "Nebula / 星云计划"',
  );
  await expect(page.getByTestId("rac-form-json")).toContainText(
    '"budget": 4800',
  );
  await expect(page.getByTestId("rac-form-json")).toContainText(
    '"code": "RAC-2026"',
  );
  await expect(page.getByTestId("rac-form-submitted")).toContainText(
    "Nebula / 星云计划",
  );
  await expect(page.getByTestId("rac-form-submitted")).toContainText(
    "RAC-2026",
  );
});

test("form guided demo leaves other pages untouched", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/#/search:rac");
  await expect(page.getByTestId("rac-search-count")).toHaveText("6 projects");
  const otherUrl = page.url();

  const demoPage = await page.context().newPage();
  try {
    await demoPage.goto("/#/form:rac");
    await startDemo(demoPage);
    await expect(page.getByTestId("rac-demo-overlay")).toHaveCount(0);
    await expect(page.getByTestId("rac-search-count")).toHaveText("6 projects");
    await demoPage.getByTestId("rac-demo-stop").click();
    await expect(demoPage.getByTestId("rac-demo-state")).toHaveText(
      "Demonstration stopped.",
    );
    await expect(demoPage.getByTestId("rac-demo-overlay")).toBeHidden();
  } finally {
    await demoPage.close();
  }

  // The spectator page never moved and never entered a run.
  await expect(page).toHaveURL(otherUrl);
  await expect(page.getByTestId("rac-demo-state")).not.toHaveText(
    /complete|running|Step/i,
  );
  await expect(page.getByTestId("rac-search-count")).toHaveText("6 projects");
});
