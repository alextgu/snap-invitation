import { expect, test, type Locator, type Page } from "@playwright/test";

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await target.evaluate((element) => document.activeElement === element)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Keyboard focus did not reach ${await target.getAttribute("aria-label") ?? await target.getAttribute("name") ?? "target"}.`);
}

async function createGuestUrl(page: Page): Promise<string> {
  await page.goto("/");
  await page.getByTestId("candidate-date").first().click();
  await page.getByLabel("Event title").fill("Keyboard picnic");
  await page.getByRole("button", { name: "Create private invite" }).click();
  return page.getByLabel("Guest link").inputValue();
}

test("guest response is keyboard usable with reduced motion at mobile width", async ({ browser, page }, testInfo) => {
  const runKey = `${Date.now()}-${testInfo.workerIndex}`;
  await page.setExtraHTTPHeaders({ "CF-Connecting-IP": `e2e-a11y-host-${runKey}` });
  const guestUrl = await createGuestUrl(page);
  const guest = await browser.newContext({
    extraHTTPHeaders: { "CF-Connecting-IP": `e2e-a11y-guest-${runKey}` },
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  const guestPage = await guest.newPage();
  await guestPage.goto(guestUrl);
  await expect(guestPage.getByLabel("Your name")).toBeEnabled();

  expect(await guestPage.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  expect(await guestPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const reducedMotionStyles = await guestPage.getByRole("button", { name: "Save response" }).evaluate((element) => {
    const style = getComputedStyle(element);
    const milliseconds = (value: string) => value.endsWith("ms") ? Number.parseFloat(value) : Number.parseFloat(value) * 1_000;
    return {
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      transitionDurationsMs: style.transitionDuration.split(",").map((value) => milliseconds(value.trim())),
    };
  });
  expect(reducedMotionStyles).toEqual({
    scrollBehavior: "auto",
    transitionDurationsMs: [0.001, 0.001],
  });

  const name = guestPage.getByLabel("Your name");
  await tabTo(guestPage, name);
  const focusStyle = await name.evaluate((element) => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(focusStyle.style).not.toBe("none");
  expect(Number.parseFloat(focusStyle.width)).toBeGreaterThanOrEqual(3);
  await guestPage.keyboard.type("Kai");

  const firstSlot = guestPage.getByRole("checkbox").nth(0);
  await tabTo(guestPage, firstSlot);
  await guestPage.keyboard.press("Space");
  await expect(firstSlot).toBeChecked();
  const secondSlot = guestPage.getByRole("checkbox").nth(1);
  await tabTo(guestPage, secondSlot);
  await guestPage.keyboard.press("Space");
  await expect(secondSlot).toBeChecked();

  const save = guestPage.getByRole("button", { name: "Save response" });
  await tabTo(guestPage, save);
  await guestPage.keyboard.press("Enter");
  const confirmationHeading = guestPage.getByRole("heading", { name: "Thanks for sharing your availability." });
  await expect(confirmationHeading).toBeVisible();
  expect(await confirmationHeading.evaluate((element) => {
    const duration = getComputedStyle(element.parentElement!).animationDuration;
    return duration.endsWith("ms") ? Number.parseFloat(duration) : Number.parseFloat(duration) * 1_000;
  })).toBe(0.001);
  expect(await guestPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await guest.close();
});
