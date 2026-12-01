export interface DocsGroup {
  name: string;
  pages: string[];
}

export interface DocsPage {
  title: string;
  excerpt: string;
  preserveArticle?: boolean;
}

export interface DocsHeading {
  level: number;
  id: string;
  label: string;
  title: string;
  content: string;
}

export interface DocsSection {
  id: string;
  title: string;
  content: string;
}

export interface DocsSearchEntry {
  title: string;
  pageTitle?: string;
  url: string;
  excerpt: string;
  content?: string;
}

export function buildSidebar(groups: DocsGroup[], pages: Record<string, DocsPage>, activeKey: string): string;
export function buildSearchIndex(pages: Record<string, DocsPage>, sections?: Record<string, DocsSection[]>): DocsSearchEntry[];
export function assemblePage(skeleton: string, title: string, sidebar: string, article: string, description: string, canonical: string, extra?: Record<string, string>): string;
export function escapeHtml(value: string): string;
export function slugify(text: string): string;
export function stripHeadingLinks(article: string): string;
export function collectHeadings(article: string): DocsHeading[];
export function decorateHeadings(article: string): string;
export function buildToc(headings: DocsHeading[]): string;
export function buildPageNavigation(groups: DocsGroup[], pages: Record<string, DocsPage>, activeKey: string): string;

export interface DocsManifest {
  groups: DocsGroup[];
  pages: Record<string, DocsPage>;
}

export interface BuiltDocsPage {
  key: string;
  html: string;
}

export interface BuiltDocs {
  pages: BuiltDocsPage[];
  searchIndex: DocsSearchEntry[];
  llms: string;
  llmsFull: string;
}

export function docsPath(key: string): string;
export function docsUrl(key: string): string;
export function rewriteDocsLinks(html: string): string;
export function buildDocs(input: { manifest: DocsManifest; skeleton: string; articles: Record<string, string>; sdkHash: string }): BuiltDocs;
