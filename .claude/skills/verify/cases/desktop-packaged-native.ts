// Usage: OUT=<dir> tsx cases/desktop-packaged-native.ts <Uxie.app> <cdp-port> <inspect-port> <a.pdf> <b.pdf>
// Drives a packaged build on a throwaway profile: opening PDFs from Finder, app menu, updates, window state.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { Page } from "playwright";
import { desktopPage } from "../connect.ts";
import { mainEval } from "../main-eval.ts";

const [appPath, cdpArg, inspectArg, pdfA, pdfB] = process.argv.slice(2);
const cdp = Number(cdpArg);
const inspect = Number(inspectArg);
const out = process.env.OUT ?? `${process.cwd()}/.verify-artifacts`;
const profile = mkdtempSync(join(tmpdir(), "uxie-packaged-"));
const title = (pdf: string) => basename(pdf).replace(/\.pdf$/i, "");

function check(name: string, ok: boolean, detail: unknown = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`, detail);
  if (!ok) process.exitCode = 1;
}

async function launch(): Promise<Page> {
  const child = spawn(
    `${appPath}/Contents/MacOS/Uxie`,
    [`--user-data-dir=${profile}`, `--remote-debugging-port=${cdp}`, `--inspect=${inspect}`],
    { stdio: "ignore" },
  );
  exited = new Promise((resolve) => child.on("exit", () => resolve()));
  for (let i = 0; i < 60; i++) {
    try {
      const page = await desktopPage(cdp);
      await page.getByText("Your library").waitFor();
      return page;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error("packaged app never showed the library");
}
let exited: Promise<void> = Promise.resolve();

const main = <T>(body: string) => mainEval<T>(inspect, `const { app, BrowserWindow, Menu, dialog } = require("electron"); ${body}`);
const clickMenu = (id: string) => main(`Menu.getApplicationMenu().getMenuItemById(${JSON.stringify(id)}).click()`);

try {
  let page = await launch();
  await page.screenshot({ path: `${out}/library-empty.png` });

  // Finder opens a file through LaunchServices, which reaches the running copy of this bundle.
  execFileSync("open", ["-a", appPath, pdfA, pdfB]);
  const dialogBox = page.getByRole("dialog");
  await dialogBox.locator("img").waitFor();
  await page.screenshot({ path: `${out}/opened-from-finder.png` });
  check("first opened PDF is reviewed", await dialogBox.getByText(basename(pdfA)).first().isVisible());
  await dialogBox.getByRole("button", { name: "Import" }).click();
  await dialogBox.getByText(basename(pdfB)).first().waitFor();
  check("second opened PDF follows the first", true);
  await dialogBox.getByRole("button", { name: "Import" }).click();
  await dialogBox.waitFor({ state: "detached" });
  await page.getByText(title(pdfB), { exact: true }).first().waitFor();

  await page.getByText(title(pdfA), { exact: true }).first().click();
  await page.locator('.page[data-page-number="1"] .textLayer span[role="presentation"]').first().waitFor();
  await page.screenshot({ path: `${out}/reader.png` });
  execFileSync("open", ["-a", appPath, pdfB]);
  await dialogBox.getByText(basename(pdfB)).first().waitFor();
  check("opening a PDF while reading keeps the reader open", (await page.locator(".page[data-page-number]").count()) > 0);
  execFileSync("open", ["-a", appPath, pdfA]);
  await page.getByText("Another PDF is waiting. Finish this one first.").waitFor();
  check("a PDF opened during a review is announced and waits", await dialogBox.getByText(basename(pdfB)).first().isVisible());
  await dialogBox.getByRole("button", { name: "Import" }).click();
  await dialogBox.getByText(basename(pdfA)).first().waitFor();
  await dialogBox.getByRole("button", { name: /remove|clear/i }).click();
  await dialogBox.getByText(basename(pdfA)).waitFor({ state: "detached" });
  execFileSync("open", ["-a", appPath, pdfB]);
  await dialogBox.getByText(basename(pdfB)).first().waitFor();
  check("a PDF opened while the dialog is empty loads into it", true);
  await dialogBox.getByRole("button", { name: "Import" }).click();
  await page.getByText(/^Added ".+" to your library$/).first().waitFor();
  check("importing while reading confirms it and stays in the reader", (await page.locator(".page[data-page-number]").count()) > 0);
  await page.screenshot({ path: `${out}/imported-while-reading.png` });

  await clickMenu("settings");
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  check("Settings menu item opens Settings", true);
  await page.screenshot({ path: `${out}/settings.png` });
  await page.keyboard.press("Escape");

  const labels = await main<string[]>(
    "return Menu.getApplicationMenu().items.flatMap((m) => m.submenu.items.map((i) => m.label + ' > ' + i.label)).filter((l) => !l.endsWith('> '))",
  );
  console.log(labels.join("\n"));
  check("no developer items in a packaged menu", !labels.some((l) => /Reload|Developer/.test(l)));

  await main("globalThis.shown = []; dialog.showMessageBox = async (o) => { shown.push(o.message); return { response: 1 }; }");
  await clickMenu("check-for-updates");
  await new Promise((resolve) => setTimeout(resolve, 4000));
  console.log("update dialog:", await main("return globalThis.shown"));

  await main('app.getVersion = () => "0.0.1"');
  await page.reload();
  await page.getByText(/Uxie \d+\.\d+\.\d+ is available/).waitFor();
  await page.screenshot({ path: `${out}/update-banner.png` });
  await page.getByRole("button", { name: "Dismiss" }).click();
  await page.reload();
  await page.getByText("Your library").waitFor();
  await new Promise((resolve) => setTimeout(resolve, 4000));
  check("a dismissed update stays dismissed", (await page.getByText(/is available/).count()) === 0);

  await page.evaluate(() => { window.location.href = "file:///etc/hosts"; });
  await new Promise((resolve) => setTimeout(resolve, 500));
  check("the window can't be navigated away", /index\.html/.test(page.url()), page.url());

  // Playwright waits forever on a page whose navigation was cancelled, so these come last before a new window.
  await main("const { shell } = require('electron'); globalThis.opened = []; shell.openExternal = async (url) => { opened.push(url); }");
  await page.evaluate(() => { window.location.href = "https://example.com/"; });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const opened = await main<string[]>("return globalThis.opened");
  check("a plain web link opens in the browser", opened.join() === "https://example.com/" && /index\.html/.test(page.url()), opened);

  await main("BrowserWindow.getAllWindows()[0].setBounds({ x: 80, y: 90, width: 1111, height: 777 })");
  await main("const win = BrowserWindow.getAllWindows()[0]; await new Promise((resolve) => { win.once('closed', resolve); win.close(); })");
  await clickMenu("settings");
  await new Promise((resolve) => setTimeout(resolve, 1500));
  page = await desktopPage(cdp);
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  check("Settings opens a window when none is left", true);
  await main("setTimeout(() => app.quit(), 50)");
  await exited;
  console.log(readFileSync(join(profile, "window-state.json"), "utf8"));

  page = await launch();
  const bounds = await main<{ x: number; y: number; width: number; height: number }>("return BrowserWindow.getAllWindows()[0].getBounds()");
  check("window comes back where it was", JSON.stringify(bounds) === JSON.stringify({ x: 80, y: 90, width: 1111, height: 777 }), bounds);
  check("library survives a restart", await page.getByText(title(pdfA), { exact: true }).first().isVisible());
} finally {
  await main("setTimeout(() => app.quit(), 50)").catch(() => {});
  await exited;
  rmSync(profile, { recursive: true, force: true });
}
process.exit();
