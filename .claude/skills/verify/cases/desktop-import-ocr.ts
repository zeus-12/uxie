// Usage: OUT=<dir> tsx cases/desktop-import-ocr.ts <cdp-port> <inspect-port> <scanned.pdf>
// Imports a scanned PDF with OCR through the Add PDF dialog and checks the page text becomes selectable.
import { execFileSync } from "node:child_process";
import { desktopPage } from "../connect.ts";
import { caption, glideClick, hold, installOverlays, record } from "../record.ts";

const [cdp, inspect, pdf] = process.argv.slice(2);
const out = process.env.OUT ?? `${process.cwd()}/.verify-artifacts`;
const here = new URL("..", import.meta.url).pathname;
execFileSync("node", [`${here}stub-picker.mjs`, inspect, pdf], { stdio: "inherit" });

const page = await desktopPage(Number(cdp));
await page.setViewportSize({ width: 1280, height: 820 });
await installOverlays(page, []);
await page.reload();
await page.getByRole("button", { name: "Add PDF" }).waitFor();
const stop = await record(page, "desktop-import-ocr");

await caption(page, "1", "Add PDF opens the file picker, then the review dialog.");
await glideClick(page, page.getByRole("button", { name: "Add PDF" }));
const dialog = page.getByRole("dialog");
await dialog.locator("img").waitFor({ timeout: 30000 });
await hold(page, 800);
await page.screenshot({ path: `${out}/import-review.png` });

await caption(page, "2", "Tick OCR and import.");
await glideClick(page, dialog.getByRole("checkbox"));
await page.screenshot({ path: `${out}/import-ocr-on.png` });
await glideClick(page, dialog.getByRole("button", { name: "Import" }));
await dialog.getByText(/Recognized \d+ of \d+ pages/).waitFor({ timeout: 120000 });
await page.screenshot({ path: `${out}/import-progress.png` });
await dialog.waitFor({ state: "detached", timeout: 300000 });

const title = pdf.split("/").pop()!.replace(/\.pdf$/i, "");
await caption(page, "3", "Open it: the scanned text is now real, selectable text.");
await glideClick(page, page.getByText(title, { exact: true }).first());
const layer = page.locator('.page[data-page-number="1"] .textLayer');
await layer.locator("span").first().waitFor({ timeout: 60000 });
const text = (await layer.innerText()).replace(/\s+/g, " ").trim();
console.log(`page 1 text layer: ${JSON.stringify(text.slice(0, 120))}`);
if (text.length < 20) throw new Error("OCR text layer missing on page 1");
await hold(page, 1500);
await page.screenshot({ path: `${out}/import-reader.png` });
await stop();
process.exit(0);
