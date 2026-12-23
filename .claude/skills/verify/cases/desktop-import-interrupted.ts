// Usage: tsx cases/desktop-import-interrupted.ts <cdp-port> <inspect-port> <a.pdf> <b.pdf>
// A file picked after the dialog was closed must still be reviewed, and unreadable opened PDFs must be named and skipped.
import { basename } from "node:path";
import { desktopPage } from "../connect.ts";
import { mainEval } from "../main-eval.ts";

const [cdp, inspect, pdfA, pdfB] = process.argv.slice(2);
const main = <T>(body: string) => mainEval<T>(Number(inspect), `const { app, dialog } = require("electron"); ${body}`);
const openFile = (path: string) => main(`app.emit("open-file", { preventDefault() {} }, ${JSON.stringify(path)})`);
const page = await desktopPage(Number(cdp));
page.setDefaultTimeout(8000);
const box = page.getByRole("dialog");
const failures: string[] = [];
async function check(name: string, run: () => Promise<unknown>) {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`FAIL ${name}: ${String(e).split("\n")[0]}`);
  }
}

await page.getByText("Your library").waitFor();
await openFile(pdfA);
await box.getByText(basename(pdfA)).waitFor();
await box.getByRole("button", { name: "Remove file" }).click();
await main("dialog.showOpenDialog = () => new Promise((resolve) => { globalThis.finishPick = resolve; })");
await box.getByText(/browse|click|drop/i).first().click();
await page.keyboard.press("Escape");
await box.waitFor({ state: "detached" });
await main(`globalThis.finishPick({ canceled: false, filePaths: [${JSON.stringify(pdfB)}] })`);
await check("a file picked after the dialog closed is reviewed", () => box.getByText(basename(pdfB)).waitFor());
if (await box.count()) await page.keyboard.press("Escape");
await box.waitFor({ state: "detached" });

await openFile("/nonexistent/gone.pdf");
await check("a missing PDF is named in plain words", () => page.getByText("Couldn't open gone.pdf", { exact: true }).waitFor());
await openFile(pdfA);
await check("the next opened PDF still opens", () => box.getByText(basename(pdfA)).waitFor());

async function drop(read: "slow" | "fails") {
  await page.evaluate((read) => {
    const file = new File(["%PDF-1.4"], "dropped.pdf", { type: "application/pdf" });
    file.arrayBuffer = () =>
      new Promise((resolve, reject) =>
        read === "slow" ? setTimeout(() => resolve(new ArrayBuffer(8)), 1000) : reject(new Error("unreadable file")),
      );
    const transfer = new DataTransfer();
    Object.defineProperty(transfer, "files", { value: [file] });
    const zone = [...document.querySelectorAll("[role=dialog] *")].filter((el) => /drop|choose/i.test(el.textContent ?? "")).at(-1)!;
    zone.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, read);
}
await box.getByRole("button", { name: "Remove file" }).click();
await drop("fails");
await check("an unreadable dropped file shows its error", () => page.getByText("unreadable file").waitFor());
await drop("slow");
await page.keyboard.press("Escape");
await page.waitForTimeout(2000);
await check("a drop cancelled mid-read stays cancelled", async () => {
  if (await box.count()) throw new Error("dialog came back");
});
await openFile(pdfB);
await check("opening still works after a cancelled drop", () => box.getByText(basename(pdfB)).waitFor());

await box.getByRole("button", { name: "Remove file" }).click();
await box.getByText(/browse|click|drop/i).first().click();
await openFile(pdfA);
await check("a PDF opened behind the open picker is announced", () => page.getByText(/^Another PDF is waiting/).first().waitFor());
await drop("slow");
await check("a drop behind the open picker says what to do", () => page.getByText("Close the file picker before dropping a file.").waitFor());
await main("globalThis.finishPick({ canceled: true, filePaths: [] })");
await check("closing the picker brings up the PDF that waits behind the open picker", () => box.getByText(basename(pdfA)).waitFor());
process.exit(failures.length ? 1 : 0);
