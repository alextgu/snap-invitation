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

test("host collects two private responses and locks a plan", async ({ browser }, testInfo) => {
  const evidence: BrowserEvidence = {
    consoleErrors: [],
    pageErrors: [],
    failedApiResponses: [],
    successfulApiRequests: [],
  };
  const runKey = `${Date.now()}-${testInfo.workerIndex}`;
  const host = await browser.newContext({ extraHTTPHeaders: { "CF-Connecting-IP": `e2e-host-${runKey}` } });
  const guestA = await browser.newContext({ extraHTTPHeaders: { "CF-Connecting-IP": `e2e-guest-a-${runKey}` } });
  const guestB = await browser.newContext({ extraHTTPHeaders: { "CF-Connecting-IP": `e2e-guest-b-${runKey}` } });
  const hostPage = await host.newPage();
  captureEvidence(hostPage, evidence);

  await hostPage.goto("/");
  await hostPage.getByTestId("candidate-date").first().click();
  await hostPage.getByLabel("Event title").fill("Lake hike");
  await hostPage.getByLabel("Quorum").fill("2");
  await hostPage.getByRole("button", { name: "Create private invite" }).click();

  const guestUrl = await hostPage.getByLabel("Guest link").inputValue();
  const manageUrl = await hostPage.getByLabel("Private management link").inputValue();
  const eventSlug = new URL(guestUrl).pathname.split("/").at(-1);
  expect(eventSlug).toBeTruthy();
  expect(guestUrl).toContain("/e/");
  expect(manageUrl).toContain("/manage/");
  expect(guestUrl).not.toBe(manageUrl);

  const spoofedHeaderResponse = await host.request.get(guestUrl, {
    headers: {
      host: "localhost:3000",
      "x-forwarded-host": "attacker.invalid",
      "x-forwarded-proto": "http",
    },
  });
  expect(spoofedHeaderResponse.status()).toBe(200);
  expect(await spoofedHeaderResponse.text()).toContain("Lake hike");

  const guestAPage = await submitPrivateResponse(guestA, guestUrl, "Ari", evidence);
  await submitPrivateResponse(guestB, guestUrl, "Bea", evidence);

  const guestACookie = (await guestA.cookies()).find((cookie) => cookie.name === "eventgo_invite_guest");
  const guestBCookie = (await guestB.cookies()).find((cookie) => cookie.name === "eventgo_invite_guest");
  expect(guestACookie?.value).toBeTruthy();
  expect(guestBCookie?.value).toBeTruthy();
  expect(guestACookie?.value).not.toBe(guestBCookie?.value);

  await guestAPage.reload();
  await expect(guestAPage.getByLabel("Your name")).toHaveValue("Ari");
  await expect(guestAPage.getByRole("radio", { name: "In" })).toBeChecked();
  await expect(guestAPage.getByRole("checkbox").nth(0)).toBeChecked();
  await expect(guestAPage.getByRole("checkbox").nth(1)).toBeChecked();
  await expect(guestAPage.getByText("Bea")).toHaveCount(0);
  await expect(guestAPage.getByRole("heading", { name: "Private responses" })).toHaveCount(0);

  const publicResponse = await guestA.request.get(`/api/events/${eventSlug}`);
  expect(publicResponse.status()).toBe(200);
  const publicPayload = await publicResponse.json() as Record<string, unknown>;
  expect(Object.keys(publicPayload).sort()).toEqual(["event", "summary"]);
  expect(Object.keys(publicPayload.event as Record<string, unknown>).sort()).toEqual([
    "candidateDates", "createdAt", "dailyEndHour", "dailyStartHour", "description", "durationHours",
    "emoji", "location", "lockedEndAt", "lockedStartAt", "publicSlug", "quorum", "status", "timezone",
    "title", "updatedAt",
  ]);
  expect(publicPayload.summary).toEqual({
    responseCount: 2,
    quorumReached: true,
    presentationStage: "ready",
  });
  expect(JSON.stringify(publicPayload)).not.toMatch(/Ari|Bea|responses|hostEmail|management|inCount|maybeCount|outCount|availableSlotStarts/i);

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
  expect(evidence.successfulApiRequests.filter((entry) => entry.includes("/rsvp 200"))).toHaveLength(5);
  expect(evidence.successfulApiRequests.some((entry) => entry.includes("/lock 200"))).toBe(true);
  expect(evidence.failedApiResponses).toEqual([]);
  expect(evidence.consoleErrors).toEqual([]);
  expect(evidence.pageErrors).toEqual([]);

  await Promise.all([host.close(), guestA.close(), guestB.close()]);
});
