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

test("guest response is keyboard usable with reduced motion at mobile width", async ({ browser, page }) => {
  const guestUrl = await createGuestUrl(page);
  const guest = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  const guestPage = await guest.newPage();
  await guestPage.goto(guestUrl);
  await expect(guestPage.getByLabel("Your name")).toBeEnabled();

  expect(await guestPage.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
  expect(await guestPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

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
  await expect(guestPage.getByRole("heading", { name: "Thanks for sharing your availability." })).toBeVisible();
  expect(await guestPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await guest.close();
});
