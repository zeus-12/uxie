function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function hslTriple([r, g, b]: [number, number, number]): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const range = max - min;
  if (range === 0) return `0 0% ${(lightness * 100).toFixed(1)}%`;

  const saturation = range / (1 - Math.abs(2 * lightness - 1));
  const sector =
    max === r
      ? ((g - b) / range + 6) % 6
      : max === g
        ? (b - r) / range + 2
        : (r - g) / range + 4;
  return `${(sector * 60).toFixed(1)} ${(saturation * 100).toFixed(1)}% ${(lightness * 100).toFixed(1)}%`;
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const MIN_WHITE_CONTRAST = 3;

export function accentTokens(hex: string): {
  color: string;
  foreground: string;
} {
  const rgb = channels(hex);
  const whiteContrast = 1.05 / (luminance(rgb) + 0.05);
  return {
    color: hslTriple(rgb),
    foreground:
      whiteContrast >= MIN_WHITE_CONTRAST ? "0 0% 100%" : "0 0% 10%",
  };
}
