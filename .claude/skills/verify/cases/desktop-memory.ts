// Usage: tsx cases/desktop-memory.ts <cdp-port> <inspect-port> <book title>
// Prints what each process really holds (macOS `footprint`) while opening, scrolling and closing a long PDF. Compare runs of `prod` builds.
import { execFileSync } from "node:child_process";
import { desktopPage } from "../connect.ts";
import { mainEval } from "../main-eval.ts";

const [cdp, inspect, title] = process.argv.slice(2);
const MB = { KB: 1 / 1024, MB: 1, GB: 1024 };
const page = await desktopPage(Number(cdp));
page.setDefaultTimeout(30000);

function footprintMb(pid: number): number {
  const match = execFileSync("footprint", [String(pid)], { encoding: "utf8" }).match(/phys_footprint: ([\d.]+) (KB|MB|GB)/);
  if (!match) throw new Error(`no footprint for ${pid}`);
  return Number(match[1]) * MB[match[2] as keyof typeof MB];
}

async function sample(label: string) {
  await page.waitForTimeout(4000);
  const processes = await mainEval<{ pid: number; type: string }[]>(
    Number(inspect),
    `return require("electron").app.getAppMetrics().map(({ pid, type }) => ({ pid, type }))`,
  );
  const sizes = processes.map(({ pid, type }) => ({ type, mb: Math.round(footprintMb(pid)) }));
  const total = sizes.reduce((sum, { mb }) => sum + mb, 0);
  const dom = await page.evaluate(() => ({
    canvases: document.querySelectorAll("canvas").length,
    nodes: document.querySelectorAll("*").length,
  }));
  console.log(label.padEnd(18), `${total} MB`, sizes.map(({ type, mb }) => `${type} ${mb}`).join(", "), dom);
}

async function open() {
  await page.getByText(title).first().click();
  await page.locator(".page canvas").first().waitFor();
}

async function close() {
  await page.getByLabel("Back to library").click();
  await page.getByText("Your library").waitFor();
}

await sample("library");
await open();
await sample("opened");
await page.evaluate(async () => {
  const scroller = document.querySelector(".PdfHighlighter")!;
  scroller.scrollTop = 0;
  for (let i = 0; i < 60; i++) {
    scroller.scrollBy(0, 900);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
});
await sample("after scrolling");
await close();
await sample("closed");
for (let i = 0; i < 4; i++) {
  await open();
  await page.waitForTimeout(1200);
  await close();
}
await sample("reopened 4 times");
process.exit();
