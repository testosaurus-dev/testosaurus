export const PROMPT_STYLE_KEY = 'testosaurus.promptStyle';

export function readPromptStyle(): string | null {
  try {
    const value = window.localStorage.getItem(PROMPT_STYLE_KEY);
    return value ? value : null;
  } catch {
    return null;
  }
}

export function writePromptStyle(slug: string | null): void {
  try {
    if (slug === null) window.localStorage.removeItem(PROMPT_STYLE_KEY);
    else window.localStorage.setItem(PROMPT_STYLE_KEY, slug);
  } catch {
    return;
  }
}
