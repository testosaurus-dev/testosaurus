import {
  CONSOLE_ENTRIES_MAX,
  CONSOLE_TEXT_MAX,
  LANGUAGE_MAX,
  TITLE_MAX,
  USER_AGENT_MAX,
  sanitizeText,
  sanitizeUrl
} from '@testosaurus/shared';
import type { ConsoleEntry, ContextSnapshot } from '@testosaurus/shared';

const WIDGET_LOG_PREFIX = '[testosaurus]';

function isPageEntry(entry: ConsoleEntry): boolean {
  return !entry.text.startsWith(WIDGET_LOG_PREFIX);
}

export function captureContext(consoleEntries: ConsoleEntry[]): ContextSnapshot {
  return {
    url: sanitizeUrl(window.location.href),
    title: sanitizeText(document.title, TITLE_MAX),
    userAgent: sanitizeText(navigator.userAgent, USER_AGENT_MAX),
    viewport: { width: window.innerWidth, height: window.innerHeight },
    language: sanitizeText(navigator.language, LANGUAGE_MAX),
    console: consoleEntries.filter(isPageEntry).slice(-CONSOLE_ENTRIES_MAX).map((entry) => ({ ...entry, text: sanitizeText(entry.text, CONSOLE_TEXT_MAX) }))
  };
}
