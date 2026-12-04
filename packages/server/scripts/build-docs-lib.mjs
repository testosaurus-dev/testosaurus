import { replaceVersionRefs } from './stamp-sdk-version.mjs';

const HEADING_PATTERN = /<h([23])([^>]*)>([\s\S]*?)<\/h\1>/g;
const HEADING_LINK_PATTERN = /<a class="heading-link"[^>]*>[\s\S]*?<\/a>/g;
const DOCS_HTML_HREF = /href="\/docs\/([A-Za-z0-9_-]+)\.html([#?][^"]*)?"/g;
const SITE_URL = 'https://testosaurus.dev';

export function docsPath(key) {
  return key === 'index' ? '/docs/' : `/docs/${key}`;
}

export function docsUrl(key) {
  return `${SITE_URL}${docsPath(key)}`;
}

export function rewriteDocsLinks(html) {
  return html.replace(DOCS_HTML_HREF, (_href, key, suffix = '') => `href="${docsPath(key)}${suffix}"`);
}

export function buildSidebar(groups, pages, activeKey) {
  return groups.map((group) => {
    const links = group.pages.map((key) => {
      const page = pages[key];
      const active = key === activeKey ? ' class="active" aria-current="page"' : '';
      return `        <a href="${docsPath(key)}"${active}>${page.title}</a>`;
    }).join('\n');
    return `      <div class="sidebar-group">\n        <h4>${group.name}</h4>\n${links}\n      </div>`;
  }).join('\n');
}

export function buildSearchIndex(pages, sections = {}) {
  return Object.entries(pages).flatMap(([key, page]) => [
    {
      title: page.title,
      url: docsPath(key),
      excerpt: page.excerpt
    },
    ...(sections[key] ?? []).map((section) => ({
      title: section.title,
      pageTitle: page.title,
      url: `${docsPath(key)}#${section.id}`,
      excerpt: section.content.slice(0, 160),
      content: section.content
    }))
  ]);
}

export function assemblePage(skeleton, title, sidebar, article, description, canonical, extra = {}) {
  const required = { '{{TITLE}}': title, '{{SIDEBAR_GROUPS}}': sidebar, '{{ARTICLE}}': article, '{{DESCRIPTION}}': description, '{{CANONICAL}}': canonical, ...extra };
  let out = skeleton;
  for (const [token, value] of Object.entries(required)) {
    if (!out.includes(token)) throw new Error(`skeleton missing placeholder ${token}`);
    out = out.split(token).join(value);
  }
  return out;
}

export function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function decodeEntities(value) {
  return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function htmlToText(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function headingParts(attributes, inner) {
  const label = inner.replace(/<[^>]+>/g, '').trim();
  const title = decodeEntities(label);
  const id = attributes.match(/\sid="([^"]*)"/)?.[1] ?? slugify(title);
  return { id, label, title };
}

export function stripHeadingLinks(article) {
  return article.replace(HEADING_LINK_PATTERN, '');
}

export function collectHeadings(article) {
  const matches = [...article.matchAll(HEADING_PATTERN)];
  return matches.map((match, index) => {
    const [source, level, attributes, inner] = match;
    const end = match.index + source.length;
    const next = matches[index + 1]?.index ?? article.length;
    return { level: Number(level), ...headingParts(attributes, inner), content: htmlToText(article.slice(end, next)) };
  });
}

export function decorateHeadings(article) {
  return article.replace(HEADING_PATTERN, (_heading, level, attributes, inner) => {
    const { id, label } = headingParts(attributes, inner);
    const attrs = /\sid="/.test(attributes) ? attributes : ` id="${id}"${attributes}`;
    return `<h${level}${attrs}>${inner}<a class="heading-link" href="#${id}" aria-label="Link to ${label}"><span aria-hidden="true">#</span></a></h${level}>`;
  });
}

export function buildToc(headings) {
  return headings.map((heading) => `<a class="toc-level-${heading.level}" href="#${heading.id}" data-target="${heading.id}">${heading.label}</a>`).join('\n');
}

export function buildPageNavigation(groups, pages, activeKey) {
  const order = groups.flatMap((group) => group.pages);
  const index = order.indexOf(activeKey);
  const link = (key, label, arrow) => key
    ? `<a href="${docsPath(key)}"><span>${label}</span><strong>${escapeHtml(pages[key].title)} <span aria-hidden="true">${arrow}</span></strong></a>`
    : '<span></span>';
  const previous = index > 0 ? order[index - 1] : undefined;
  const next = index >= 0 ? order[index + 1] : undefined;
  return link(previous, 'Previous', '←') + link(next, 'Next', '→');
}

function articleToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|pre)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function breadcrumbJson(title, key) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Docs', item: docsUrl('index') },
      { '@type': 'ListItem', position: 3, name: title, item: docsUrl(key) }
    ]
  });
}

function buildLlmsFiles(pages) {
  const lines = ['# Testosaurus', '', '> The report-a-problem button that gets bugs fixed. Every report is grouped and counted, and the coding agent you already use fixes it. Flat price, AI sorting included, open source, made in the EU.', '', '- [Connect your coding agent (instructions for agents)](https://testosaurus.dev/docs/connect.md): the human signs up or signs in, checks the code and clicks Allow in the browser; the agent sets up the project and the widget and connects itself with a Triage key.'];
  const full = ['# Testosaurus — full documentation', ''];
  for (const page of pages) {
    const url = docsUrl(page.key);
    lines.push(`- [${page.title}](${url}): ${page.excerpt}`);
    full.push(`## ${page.title}`, '', `URL: ${url}`, '', articleToText(page.article), '');
  }
  return { llms: lines.join('\n') + '\n', llmsFull: full.join('\n') + '\n' };
}

export function buildDocs({ manifest, skeleton, articles, sdkHash }) {
  const pages = [];
  const llmsPages = [];
  const sections = {};
  for (const key of Object.keys(manifest.pages)) {
    const page = manifest.pages[key];
    const article = replaceVersionRefs(articles[key], sdkHash);
    const headings = collectHeadings(article);
    const group = manifest.groups.find((candidate) => candidate.pages.includes(key));
    const html = assemblePage(skeleton, escapeHtml(page.title), buildSidebar(manifest.groups, manifest.pages, key), decorateHeadings(article), escapeHtml(page.excerpt || page.title), docsUrl(key), {
      '{{GROUP}}': escapeHtml(group?.name ?? ''),
      '{{TOC}}': buildToc(headings),
      '{{PAGE_NAVIGATION}}': buildPageNavigation(manifest.groups, manifest.pages, key)
    });
    const finalHtml = key === 'live-demo' ? html.replace('/assets/site-widget.js', '/assets/demo-widget.js') : html;
    const breadcrumb = `<script type="application/ld+json">${breadcrumbJson(page.title, key)}</script>\n</head>`;
    pages.push({ key, html: rewriteDocsLinks(finalHtml).replace('</head>', () => breadcrumb) });
    llmsPages.push({ key, title: page.title, excerpt: page.excerpt || '', article });
    sections[key] = headings.map(({ id, title, content }) => ({ id, title, content }));
  }
  return { pages, searchIndex: buildSearchIndex(manifest.pages, sections), ...buildLlmsFiles(llmsPages) };
}
