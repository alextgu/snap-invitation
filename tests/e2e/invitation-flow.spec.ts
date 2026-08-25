import { expect, test, type BrowserContext, type Page } from "@playwright/test";

type BrowserEvidence = {
  consoleErrors: string[];
  pageErrors: string[];
  failedApiResponses: string[];
  successfulApiRequests: string[];
};

function captureEvidence(page: Page, evidence: BrowserEvidence): void {
  page.on("console", (message) => {
    if (message.type() === "error") evidence.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => evidence.pageErrors.push(error.message));
  page.on("response", (response) => {
    if (!response.url().includes("/api/")) return;
    const entry = `${response.request().method()} ${new URL(response.url()).pathname} ${response.status()}`;
    if (response.status() >= 400) evidence.failedApiResponses.push(entry);
    else evidence.successfulApiRequests.push(entry);
  });
}

async function submitPrivateResponse(context: BrowserContext, guestUrl: string, name: string, evidence: BrowserEvidence): Promise<Page> {
  const page = await context.newPage();
  captureEvidence(page, evidence);
  await page.goto(guestUrl);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("radio", { name: "In" }).check();
  await page.getByRole("checkbox").nth(0).press("Space");
  await expect(page.getByRole("checkbox").nth(0)).toBeChecked();
  await page.getByRole("checkbox").nth(1).press("Space");
  await expect(page.getByRole("checkbox").nth(1)).toBeChecked();
  await page.getByRole("button", { name: "Save response" }).click();
  await expect(page.getByRole("heading", { name: "Thanks for sharing your availability." })).toBeVisible();
  return page;
}

test("host collects two private responses and locks a plan", async ({ browser }) => {
  const evidence: BrowserEvidence = {
    consoleErrors: [],
    pageErrors: [],
    failedApiResponses: [],
    successfulApiRequests: [],
  };
  const host = await browser.newContext();
  const guestA = await browser.newContext();
  const guestB = await browser.newContext();
  const hostPage = await host.newPage();
  captureEvidence(hostPage, evidence);

  await hostPage.goto("/");
  await hostPage.getByTestId("candidate-date").first().click();
  await hostPage.getByLabel("Event title").fill("Lake hike");
  await hostPage.getByLabel("Quorum").fill("2");
  await hostPage.getByRole("button", { name: "Create private invite" }).click();

  const guestUrl = await hostPage.getByLabel("Guest link").inputValue();
  const manageUrl = await hostPage.getByLabel("Private management link").inputValue();
  expect(guestUrl).toContain("/e/");
  expect(manageUrl).toContain("/manage/");
  expect(guestUrl).not.toBe(manageUrl);

  const guestAPage = await submitPrivateResponse(guestA, guestUrl, "Ari", evidence);
  await submitPrivateResponse(guestB, guestUrl, "Bea", evidence);

  const guestACookie = (await guestA.cookies()).find((cookie) => cookie.name === "eventgo_invite_guest");
  const guestBCookie = (await guestB.cookies()).find((cookie) => cookie.name === "eventgo_invite_guest");
  expect(guestACookie?.value).toBeTruthy();
  expect(guestBCookie?.value).toBeTruthy();
  expect(guestACookie?.value).not.toBe(guestBCookie?.value);
  await expect(guestAPage.getByText("Bea")).toHaveCount(0);
  await expect(guestAPage.getByRole("heading", { name: "Private responses" })).toHaveCount(0);

  await hostPage.goto(manageUrl);
  await expect(hostPage.getByText("2 total responses")).toBeVisible();
  await expect(hostPage.getByRole("rowheader", { name: "Ari" })).toBeVisible();
  await expect(hostPage.getByRole("rowheader", { name: "Bea" })).toBeVisible();
  await hostPage.getByRole("button", { name: "Lock this time" }).click();
  await expect(hostPage.getByRole("heading", { name: "Make it official with EventGo" })).toBeVisible();

  await guestAPage.reload();
  await expect(guestAPage.getByText(/This event is locked, and the final time cannot be changed/i)).toBeVisible();
  await expect(guestAPage.getByRole("button", { name: "Save response" })).toHaveCount(0);
  await expect(guestAPage.getByRole("heading", { name: "Make it official with EventGo" })).toHaveCount(0);

  expect(evidence.successfulApiRequests.some((entry) => entry.startsWith("POST /api/events "))).toBe(true);
  expect(evidence.successfulApiRequests.filter((entry) => entry.includes("/rsvp 200"))).toHaveLength(4);
  expect(evidence.successfulApiRequests.some((entry) => entry.includes("/lock 200"))).toBe(true);
  expect(evidence.failedApiResponses).toEqual([]);
  expect(evidence.consoleErrors).toEqual([]);
  expect(evidence.pageErrors).toEqual([]);

  await Promise.all([host.close(), guestA.close(), guestB.close()]);
});
