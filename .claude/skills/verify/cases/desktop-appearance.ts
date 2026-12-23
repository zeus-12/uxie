// Usage: tsx cases/desktop-appearance.ts <cdp-port> <inspect-port>
// Prints the applied theme for every mode and theme, themes stored by older versions, the translucent window and the saved base URL.
import { desktopPage } from "../connect.ts";
import { mainEval } from "../main-eval.ts";

const [cdp, inspect] = process.argv.slice(2);
const p = await desktopPage(Number(cdp));
p.setDefaultTimeout(6000);
const st = async (l: string) => {
  await p.waitForTimeout(250);
  console.log(
    l.padEnd(22),
    JSON.stringify(
      await p.evaluate(() => ({
        t: document.documentElement.dataset.theme,
        d: document.documentElement.classList.contains("dark"),
        tr: document.documentElement.hasAttribute("data-translucent"),
        s: localStorage.getItem("uxie-theme"),
        bg: getComputedStyle(document.body).backgroundColor,
      })),
    ),
    await mainEval(
      Number(inspect),
      `return require("electron").nativeTheme.themeSource`,
    ),
  );
};
const open = async () => {
  await p.getByText("Your library").waitFor();
  await p
    .getByRole("button", { name: /settings/i })
    .first()
    .click();
  await p.getByLabel("Base URL").waitFor();
};
for (const old of ["tokyo-night", "rose-pine-dawn", "everforest"]) {
  await p.evaluate((o) => localStorage.setItem("uxie-theme", o), old);
  await p.reload();
  await p.getByText("Your library").waitFor();
  await st("stored " + old);
}
await open();
for (const m of ["Light", "Dark"])
  for (const t of ["Default", "Tokyo Night", "Rosé Pine", "Kanagawa", "Ayu"]) {
    await p.getByRole("button", { name: m, exact: true }).click();
    await p.getByRole("button", { name: t, exact: true }).click();
    await st(m + " " + t);
  }
await p.getByRole("button", { name: "System", exact: true }).click();
await st("System Ayu");
await p.getByRole("switch", { name: /Translucent/ }).click();
await st("translucent on");
await p.reload();
await p.getByText("Your library").waitFor();
await st("after reload");
await open();
await p.getByRole("button", { name: "Dark", exact: true }).click();
await st("dark translucent");
await p.getByRole("switch", { name: /Translucent/ }).click();
await st("translucent off");
const u = p.getByLabel("Base URL");
await u.fill("");
await u.click();
await p.keyboard.type("http://localhost:1/v1");
await p.getByRole("button", { name: "Save" }).click();
await p.getByText("Saved").waitFor();
await p.reload();
await open();
console.log("url kept:", await p.getByLabel("Base URL").inputValue());
await p.keyboard.press("Escape");
process.exit(0);
