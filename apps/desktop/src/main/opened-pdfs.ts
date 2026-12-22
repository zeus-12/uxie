import type { PickedPdf } from "../ipc-contract";
import { readPdf } from "./pdf";

const paths: string[] = [];

export function queueOpenedPdfs(opened: string[]): void {
  paths.push(...opened);
}

export async function takeOpenedPdf(): Promise<PickedPdf | null> {
  const path = paths.shift();
  return path === undefined ? null : readPdf(path);
}
