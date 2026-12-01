import { clockSeconds as formatClockSeconds, clockTime, shortDate } from './console-issue-model';
import type { SubmissionContext } from './submissions-api';

const BROWSERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/\bOPR\/(\d+)/, 'Opera'],
  [/\bSamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/\b(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/\bVersion\/(\d+)[^]*\bSafari\//, 'Safari']
];

const SYSTEMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Macintosh|Mac OS X/, 'macOS'],
  [/Linux|X11/, 'Linux']
];

export function browserName(userAgent: string | null | undefined): string | null {
  const text = userAgent ?? '';
  for (const [pattern, name] of BROWSERS) {
    const match = pattern.exec(text);
    if (match) return `${name} ${match[1]}`;
  }
  return null;
}

export function systemName(userAgent: string | null | undefined): string | null {
  const text = userAgent ?? '';
  for (const [pattern, name] of SYSTEMS) if (pattern.test(text)) return name;
  return null;
}

export function viewportText(context: Pick<SubmissionContext, 'viewport'>): string | null {
  const width = Number(context.viewport?.width);
  const height = Number(context.viewport?.height);
  return width > 0 && height > 0 ? `${width}×${height}` : null;
}

export function receivedAt(iso: string): string | null {
  return Number.isNaN(Date.parse(iso)) ? null : `${shortDate(iso)}, ${clockTime(iso)}`;
}

export function clockSeconds(iso: string): string | null {
  return Number.isNaN(Date.parse(iso)) ? null : formatClockSeconds(iso);
}
