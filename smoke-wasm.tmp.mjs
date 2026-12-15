import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const APP = "https://www.custom-digital-services.com/outils/convertisseur/";
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
try {
  await page.goto(APP, { waitUntil: "networkidle" });
  await page.locator('input[type="file"]').setInputFiles("tests/fixtures/tiny.png");
  const select = page.getByLabel(/Convertir vers|Convert to/).first();
  await select.waitFor({ timeout: 15000 });
  const options = await select.locator("option").allTextContents();
  console.log("cibles proposees:", options.join(","));
  await select.selectOption("avif");
  const downloadPromise = page.waitForEvent("download", { timeout: 45000 });
  await page.getByRole("button", { name: /Convertir tout|Convert all/ }).click();
  await page.getByRole("button", { name: /^(Télécharger|Download)$/ }).click({ timeout: 45000 });
  const bytes = readFileSync(await (await downloadPromise).path());
  console.log("AVIF:", bytes.subarray(4, 12).toString("latin1") === "ftypavif" ? "OK" : "BAD", bytes.length, "bytes");
} catch (e) {
  console.log("ECHEC:", String(e).slice(0, 300));
  const status = await page.locator('[data-testid^="status-"]').allTextContents().catch(() => []);
  console.log("statuts:", JSON.stringify(status));
}
console.log("consoleErrors:", JSON.stringify(errors));
await browser.close();
