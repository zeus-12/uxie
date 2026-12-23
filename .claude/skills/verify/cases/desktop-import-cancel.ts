// Usage: tsx cases/desktop-import-cancel.ts <cdp-port> <inspect-port> <scanned.pdf>
// Cancel during OCR loading and mid-recognition must leave nothing imported and the next dialog usable;
// a double-clicked Add PDF must open only one picker.
import { execFileSync } from "node:child_process";
import { desktopPage } from "../connect.ts";

const [cdp, inspect, pdf] = process.argv.slice(2);
const here = new URL("..", import.meta.url).pathname;
const page = await desktopPage(Number(cdp));
await page.reload();
const addPdf = page.getByRole("button", { name: "Add PDF" });
await addPdf.waitFor();
const cards = () => page.locator("text=" + pdf.split("/").pop()!.replace(/\.pdf$/i, "")).count();
const dialog = page.getByRole("dialog");

async function openDialog() {
  execFileSync("node", [`${here}stub-picker.mjs`, inspect, pdf]);
  await addPdf.click();
  await dialog.locator("img").waitFor({ timeout: 60000 });
}

async function cancelAt(label: RegExp, name: string) {
  await openDialog();
  await dialog.getByRole("checkbox").click();
  await dialog.getByRole("button", { name: "Import" }).click();
  await dialog.getByText(label).waitFor({ timeout: 180000 });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await page.waitForTimeout(12000);
  console.log(`${name}: cards after cancel = ${await cards()}`);
}

const before = await cards();
await cancelAt(/Loading OCR|Reading PDF/, "cancel while loading");
await openDialog();
const importEnabled = await dialog.getByRole("button", { name: "Import" }).isEnabled();
const checkboxEnabled = await dialog.getByRole("checkbox").isEnabled();
console.log(`next dialog after cancel: Import enabled=${importEnabled}, OCR enabled=${checkboxEnabled}`);
await page.keyboard.press("Escape");
await cancelAt(/Recognized \d+ of/, "cancel mid-recognition");
console.log(`cards before=${before} after=${await cards()}`);

await page.evaluate(() => {
  const api = (window as any).uxieAPI;
  const original = api.pickPdf;
  (window as any).__pickCalls = 0;
  api.pickPdf = (...a: unknown[]) => { (window as any).__pickCalls++; return original(...a); };
}).catch(() => console.log("pickPdf not patchable (contextBridge object is frozen); counting dialogs instead"));
execFileSync("node", [`${here}stub-picker.mjs`, inspect, pdf]);
await addPdf.dblclick();
await page.waitForTimeout(4000);
console.log(`double-click: dialogs open = ${await dialog.count()}, pickPdf calls = ${await page.evaluate(() => (window as any).__pickCalls)}`);
process.exit(0);
