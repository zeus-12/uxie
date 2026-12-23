import { chromium, type Page } from "playwright";

export async function desktopPage(cdpPort: number): Promise<Page> {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  const page = browser.contexts()[0]?.pages().find((p) => /localhost:51\d\d|index\.html/.test(p.url()));
  if (!page) throw new Error(`no Uxie renderer on CDP port ${cdpPort}`);
  return page;
}

export async function webPage(url: string): Promise<Page> {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(url);
  return page;
}
