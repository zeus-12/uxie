import { app, dialog, net, shell } from "electron";
import { z } from "zod";
import type { UpdateCheck } from "../ipc-contract";
import { isNewerVersion } from "./version";

const REPO = "zeus-12/uxie";
export const RELEASES_URL = `https://github.com/${REPO}/releases`;

const releaseSchema = z.object({ tag_name: z.string(), html_url: z.string() });

// Notify-only: macOS won't let an app without an Apple Developer ID replace itself.
export async function checkForUpdate(): Promise<UpdateCheck> {
  try {
    const response = await net.fetch(
      `https://api.github.com/repos/${REPO}/releases/latest`,
      { headers: { Accept: "application/vnd.github+json" } },
    );
    if (!response.ok) return { status: "failed" };
    const release = releaseSchema.parse(await response.json());
    return isNewerVersion(release.tag_name, app.getVersion())
      ? {
          status: "available",
          version: release.tag_name.replace(/^v/, ""),
          url: release.html_url,
        }
      : { status: "current" };
  } catch (error) {
    console.error("[uxie] update check failed", error);
    return { status: "failed" };
  }
}

export async function checkForUpdateFromMenu(): Promise<void> {
  const update = await checkForUpdate();
  if (update.status === "available") {
    const { response } = await dialog.showMessageBox({
      message: `Uxie ${update.version} is available`,
      detail: `You have ${app.getVersion()}.`,
      buttons: ["Download", "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) await shell.openExternal(update.url);
    return;
  }
  await dialog.showMessageBox(
    update.status === "current"
      ? {
          message: "You're up to date",
          detail: `Uxie ${app.getVersion()} is the latest version.`,
        }
      : {
          type: "warning",
          message: "Couldn't check for updates",
          detail: "GitHub couldn't be reached. Try again later.",
        },
  );
}
