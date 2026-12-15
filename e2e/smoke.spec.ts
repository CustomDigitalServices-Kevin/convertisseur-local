import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test("app loads and shows the local-first banner", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("local-banner")).toBeVisible();
  await expect(page).toHaveTitle(/Convertisseur local/);
});

test("no outgoing network request carries file data", async ({ page, baseURL }) => {
  const marker = "private-record-97362";
  const externalRequests: string[] = [];
  const requestsWithData: string[] = [];
  page.on("request", (request) => {
    if (baseURL === undefined || !request.url().startsWith(`${baseURL}/`)) {
      externalRequests.push(request.url());
    }
    if (request.url().includes(marker) || request.postData()?.includes(marker)) {
      requestsWithData.push(request.url());
    }
  });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "private.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('"Private\nID",City\n' + marker + ",Paris"),
  });
  await page.getByLabel(/Convertir vers|Convert to/).selectOption("json");
  await page.getByRole("button", { name: /Convertir tout|Convert all/ }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: /^(Télécharger|Download)$/ }).click();
  const download = await pending;
  expect(JSON.parse(readFileSync(await download.path(), "utf8"))).toEqual([
    { "Private\nID": marker, City: "Paris" },
  ]);
  await page.waitForLoadState("networkidle");
  expect(externalRequests).toEqual([]);
  expect(requestsWithData).toEqual([]);
});
