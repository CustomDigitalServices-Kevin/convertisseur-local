import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "screenshots");

// Visual review captures for the D12 human gate.
const frenchTest = test.extend({ locale: "fr-FR" });

frenchTest("capture: home empty (FR)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Convertisseur local", level: 1, exact: true })).toBeVisible();
  await page.screenshot({ path: join(OUT, "01-home-fr.png"), fullPage: true });
});

test("capture: queue with mixed states", async ({ page }) => {
  await page.goto("/");
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      join(FIXTURES, "valid-3page.pdf"),
      join(FIXTURES, "markdown-rich.md"),
      join(FIXTURES, "pointer.gdoc"),
    ]);
  await page
    .getByLabel(/Convertir vers|Convert to/)
    .first()
    .selectOption("png");
  await page.getByLabel(/Convertir vers|Convert to/).nth(1).selectOption("pdf");
  await page.getByRole("button", { name: /Convertir tout|Convert all/ }).click();
  await page
    .getByRole("button", { name: /^(Télécharger|Download)$/ })
    .first()
    .waitFor({ timeout: 60_000 });
  await page.screenshot({ path: join(OUT, "02-queue-states.png"), fullPage: true });
});

frenchTest("capture: privacy page (FR)", async ({ page }, testInfo) => {
  const reference = join(OUT, "03-privacy.png");
  const before = readFileSync(reference);
  await page.goto("/");
  const privacyButton = page.getByRole("button", { name: "Confidentialité et RGPD", exact: true });
  await privacyButton.click();
  await expect(privacyButton).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Confidentialité et RGPD", level: 1, exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("03-privacy.png"), fullPage: true, animations: "disabled" });
  expect(readFileSync(reference).equals(before)).toBe(true);
});
