// Demo recording helpers for Playwright. Copy next to a demo spec and set OUT.
// Rules behind every value here are in ../SKILL.md.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";

export const OUT = process.env.DEMO_OUT ?? `${process.cwd()}/demo-videos`;

/** Cursor, click ripple, key overlay, and hidden dev overlays; survives reloads. */
export async function installOverlays(page: Page, hideSelectors = ["nextjs-portal"]) {
  // tsx compiles with keepNames, so functions sent to the page reference an __name helper.
  await page.addInitScript("window.__name = (f) => f;");
  await page.addInitScript((hide: string[]) => {
    const install = () => {
      if (document.getElementById("__demo_cursor")) return;
      const root = document.documentElement;
      const style = document.createElement("style");
      style.textContent = `${hide.join(",")}{display:none!important}`;
      root.appendChild(style);

      const cursor = document.createElement("div");
      cursor.id = "__demo_cursor";
      cursor.innerHTML =
        '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M3 2 L20 12.5 L12.6 14 L9 21.5 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
      Object.assign(cursor.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", transform: "translate(-200px,-200px)" });
      root.appendChild(cursor);
      const place = (x: number, y: number) => {
        cursor.style.transform = `translate(${x - 3}px,${y - 2}px)`;
      };
      const last = (window as unknown as { __demoAt?: [number, number] }).__demoAt;
      if (last) place(last[0], last[1]);
      window.addEventListener("mousemove", (e) => {
        (window as unknown as { __demoAt?: [number, number] }).__demoAt = [e.clientX, e.clientY];
        place(e.clientX, e.clientY);
      }, true);
      window.addEventListener("mousedown", (e) => {
        const ring = document.createElement("div");
        Object.assign(ring.style, { position: "fixed", left: `${e.clientX - 20}px`, top: `${e.clientY - 20}px`, width: "40px", height: "40px", borderRadius: "50%", border: "3px solid #7c3aed", background: "rgba(124,58,237,.25)", zIndex: "2147483646", pointerEvents: "none", transition: "transform .7s ease-out, opacity .7s ease-out" });
        root.appendChild(ring);
        requestAnimationFrame(() => {
          ring.style.transform = "scale(2)";
          ring.style.opacity = "0";
        });
        setTimeout(() => ring.remove(), 800);
      }, true);

      // Key overlay: named keys as pills, typed text as one growing pill.
      const keys = document.createElement("div");
      Object.assign(keys.style, { position: "fixed", right: "24px", bottom: "96px", display: "flex", gap: "8px", zIndex: "2147483646", pointerEvents: "none", font: "600 16px/1 ui-monospace, SFMono-Regular, Menlo, monospace" });
      root.appendChild(keys);
      const NAMED: Record<string, string> = { Enter: "Enter ⏎", Escape: "Esc", Backspace: "⌫", Tab: "Tab", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", " ": "Space" };
      let typing: HTMLDivElement | null = null;
      let fade: ReturnType<typeof setTimeout> | undefined;
      const pill = (text: string) => {
        const el = document.createElement("div");
        el.textContent = text;
        Object.assign(el.style, { padding: "8px 12px", borderRadius: "8px", background: "rgba(17,17,27,.9)", color: "#fff", border: "1px solid rgba(255,255,255,.25)", boxShadow: "0 4px 16px rgba(0,0,0,.3)" });
        keys.appendChild(el);
        while (keys.childElementCount > 4) keys.firstElementChild?.remove();
        return el;
      };
      window.addEventListener("keydown", (e) => {
        if (["Shift", "Meta", "Control", "Alt"].includes(e.key)) return;
        const secret = (e.target as HTMLInputElement | null)?.type === "password";
        const mods = `${e.metaKey ? "⌘ " : ""}${e.ctrlKey ? "⌃ " : ""}${e.altKey ? "⌥ " : ""}`;
        if (!mods && e.key.length === 1 && e.key !== " ") {
          if (!typing) typing = pill("");
          typing.textContent = secret ? "•".repeat((typing.textContent ?? "").length + 1) : `${typing.textContent}${e.key}`.slice(-40);
        } else {
          typing = null;
          pill(`${mods}${NAMED[e.key] ?? e.key.toUpperCase()}`);
        }
        clearTimeout(fade);
        fade = setTimeout(() => {
          keys.replaceChildren();
          typing = null;
        }, 1200);
      }, true);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
    else install();
  }, hideSelectors);
}

/** The caption bar: a numbered step and what is happening, in plain words. */
export async function caption(page: Page, step: string, html: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.evaluate(([s, t]) => {
        let bar = document.getElementById("__demo_caption");
        if (!bar) {
          bar = document.createElement("div");
          bar.id = "__demo_caption";
          Object.assign(bar.style, { position: "fixed", left: "50%", bottom: "18px", transform: "translateX(-50%)", maxWidth: "1100px", width: "calc(100% - 80px)", padding: "12px 18px", borderRadius: "12px", background: "rgba(17,17,27,.92)", color: "#fff", font: "500 17px/1.45 Inter, system-ui, sans-serif", zIndex: "2147483645", pointerEvents: "none", boxShadow: "0 8px 30px rgba(0,0,0,.35)" });
          document.documentElement.appendChild(bar);
        }
        bar.innerHTML = `<span style="display:inline-block;margin-right:10px;padding:2px 8px;border-radius:6px;background:#7c3aed;font-size:13px;font-weight:700">${s}</span>${t}`;
      }, [step, html]);
      return;
    } catch {
      await page.waitForLoadState("domcontentloaded");
    }
  }
}

export async function highlight(locator: Locator, on = true) {
  await locator.evaluate((el, show) => {
    const s = (el as HTMLElement).style;
    s.outline = show ? "3px solid #f59e0b" : "";
    s.outlineOffset = show ? "3px" : "";
  }, on);
}

export const hold = (page: Page, ms = 1500) => page.waitForTimeout(Math.min(ms, 2000));

/** Glides the cursor to the element (~0.4 s), then clicks and holds so the result shows. */
export async function glideClick(page: Page, locator: Locator, { click = true } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("element has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 20 });
  await page.waitForTimeout(300);
  if (!click) return;
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(800);
}

export async function typeSlowly(page: Page, text: string) {
  await page.keyboard.type(text, { delay: 50 });
}

/** Screencasts the page at full resolution; the returned function writes OUT/<name>.mp4. */
export async function record(page: Page, name: string) {
  const dir = `${OUT}/frames-${name}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const frames: { file: string; ts: number }[] = [];
  const options = { format: "jpeg", quality: 92, maxWidth: 2880, maxHeight: 1800 };
  let cdp = await page.context().newCDPSession(page);
  const start = async () => {
    cdp.on("Page.screencastFrame", async (frame: { data: string; sessionId: number; metadata: { timestamp: number } }) => {
      const file = `${dir}/${String(frames.length).padStart(6, "0")}.jpg`;
      writeFileSync(file, Buffer.from(frame.data, "base64"));
      frames.push({ file, ts: frame.metadata.timestamp });
      await cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", options);
  };
  await start();
  page.on("framenavigated", async (frame) => {
    if (frame !== page.mainFrame()) return;
    try {
      await cdp.send("Page.startScreencast", options);
    } catch {
      cdp = await page.context().newCDPSession(page);
      await start();
    }
  });
  return async () => {
    await page.waitForTimeout(1500);
    await cdp.send("Page.stopScreencast").catch(() => {});
    frames.sort((a, b) => a.ts - b.ts);
    const lines = ["ffconcat version 1.0"];
    frames.forEach((f, i) => {
      const next = frames[i + 1]?.ts ?? f.ts + 1.5;
      lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.ts).toFixed(3)}`);
    });
    lines.push(`file '${frames[frames.length - 1].file}'`);
    writeFileSync(`${dir}/list.txt`, lines.join("\n"));
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", `${dir}/list.txt`, "-vf", "scale=1920:1200:flags=lanczos,fps=30", "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${OUT}/${name}.mp4`]);
    rmSync(dir, { recursive: true, force: true });
  };
}
