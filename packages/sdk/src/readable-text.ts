const HEX_PATTERN = /^#([0-9a-fA-F]{6})$/;
const DARK_TEXT = '#0a0a0a' as const;
const WHITE_TEXT = '#ffffff' as const;
const LUMINANCE_THRESHOLD = 0.35;

function srgbChannel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function readableTextColor(hex: string): '#0a0a0a' | '#ffffff' {
  const match = HEX_PATTERN.exec(hex);
  if (!match) return DARK_TEXT;
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const luminance = 0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b);
  return luminance > LUMINANCE_THRESHOLD ? DARK_TEXT : WHITE_TEXT;
}
