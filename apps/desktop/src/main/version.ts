const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

function parse(version: string): number[] {
  const parts = VERSION.exec(version)?.slice(1).map(Number);
  if (!parts) throw new Error(`Not a release version: ${version}`);
  return parts;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const next = parse(candidate);
  const installed = parse(current);
  const changed = next.findIndex((part, i) => part !== installed[i]);
  return changed !== -1 && next[changed]! > installed[changed]!;
}
