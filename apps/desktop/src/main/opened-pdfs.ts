import { basename } from "path";
import type { OpenedPdf } from "../ipc-contract";
import { readPdf } from "./pdf";

const paths: string[] = [];

export function queueOpenedPdfs(opened: string[]): void {
  paths.push(...opened);
}

export async function takeOpenedPdf(): Promise<OpenedPdf | null> {
  const path = paths.shift();
  if (path === undefined) return null;
  try {
    return { status: "opened", pdf: await readPdf(path) };
  } catch (error) {
    console.error("[uxie] opening a PDF failed", error);
    return { status: "failed", name: basename(path) };
  }
}
