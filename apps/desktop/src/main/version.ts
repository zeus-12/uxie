const RELEASE_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;

export function isNewerVersion(candidate: string, current: string): boolean {
  const next = RELEASE_TAG.exec(candidate)?.slice(1).map(Number);
  const installed = RELEASE_TAG.exec(current)?.slice(1).map(Number);
  if (!next || !installed) return false;
  const changed = next.findIndex((part, i) => part !== installed[i]);
  return changed !== -1 && next[changed]! > installed[changed]!;
}
