import { frontBaseStyles } from './front-base-styles';
import { uiStyles } from './ui-styles';
import { skeletonStyles } from './skeleton-styles';
import { initializeAppearance } from './theme';

const BASE_URL = '/dashboard/base.css';

let baseSheet: CSSStyleSheet | null = null;
let loadingSheet: Promise<CSSStyleSheet | null> | null = null;

async function loadSheet(): Promise<CSSStyleSheet | null> {
  try {
    const res = await fetch(BASE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync([await res.text(), frontBaseStyles, uiStyles, skeletonStyles].join('\n'));
    return sheet;
  } catch (error) {
    console.error('Failed to load base styles:', error);
    return null;
  }
}

export async function adoptBaseStyles(root: ShadowRoot): Promise<void> {
  initializeAppearance(root.host);
  if (!baseSheet) {
    loadingSheet ??= loadSheet();
    baseSheet = await loadingSheet;
    loadingSheet = null;
  }
  if (!baseSheet) return;
  if (!root.adoptedStyleSheets.includes(baseSheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, baseSheet];
  }
}
