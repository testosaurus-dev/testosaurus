function initTheme() {
  const select = document.querySelector('[data-theme-choice]');
  if (!select) return;
  select.closest('label').hidden = false;
  select.value = document.documentElement.dataset.theme ?? 'system';
  select.addEventListener('change', () => {
    const value = select.value;
    if (value === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    try { localStorage.setItem('testosaurus:docs-theme', value); } catch {}
  });
}

function initNavigation() {
  const drawer = document.querySelector('[data-docs-navigation]');
  if (!drawer) return;
  const summary = drawer.querySelector('summary');
  const desktop = matchMedia('(min-width: 851px)');
  const resize = () => { drawer.open = desktop.matches; };
  resize();
  desktop.addEventListener('change', resize);
  drawer.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || desktop.matches || !drawer.open) return;
    event.preventDefault();
    drawer.open = false;
    summary.focus();
  });
  document.addEventListener('click', (event) => {
    if (!desktop.matches && drawer.open && !drawer.contains(event.target)) drawer.open = false;
  });
  document.querySelectorAll('.mobile-toc a').forEach((link) => {
    link.addEventListener('click', () => { link.closest('details').open = false; });
  });
}

function initSearch() {
  const search = document.querySelector('.docs-search');
  const input = search?.querySelector('[data-search-input]');
  const results = search?.querySelector('[data-search-results]');
  const list = search?.querySelector('[data-search-list]');
  const status = search?.querySelector('[data-search-status]');
  if (!input || !results || !list || !status) return;
  input.disabled = false;
  let pages = null;
  let pending = null;
  let failed = false;
  let dismissed = false;
  const render = () => {
    if (dismissed) return;
    results.hidden = false;
    list.replaceChildren();
    if (!pages) { status.textContent = failed ? 'Search is unavailable. Browse the guides in the navigation, or try again.' : 'Loading documentation search…'; return; }
    const query = input.value.trim().toLowerCase();
    if (!query) { status.textContent = 'Search guides, setup steps and code. Try “get_asset”.'; return; }
    const words = query.split(/\s+/);
    const matches = pages.map((page) => {
      const title = page.title.toLowerCase();
      const haystack = [page.title, page.pageTitle, page.excerpt, page.content].filter(Boolean).join(' ').toLowerCase();
      return { page, score: words.every((word) => haystack.includes(word)) ? (title.includes(query) ? 4 : page.content?.toLowerCase().includes(query) ? 2 : 1) : 0 };
    }).filter((match) => match.score).sort((a, b) => b.score - a.score).slice(0, 8);
    status.textContent = matches.length ? `${matches.length} result${matches.length === 1 ? '' : 's'}. Use arrow keys to explore.` : 'No matching sections. Try a tool name or a shorter phrase.';
    for (const { page } of matches) {
      const link = document.createElement('a');
      link.className = 'search-result';
      link.href = page.url;
      if (page.pageTitle) { const parent = document.createElement('small'); parent.textContent = page.pageTitle; link.append(parent); }
      const title = document.createElement('strong');
      title.textContent = page.title;
      const excerpt = document.createElement('p');
      excerpt.textContent = page.excerpt;
      link.append(title, excerpt);
      list.append(link);
    }
  };
  const load = () => {
    if (pages || pending) return;
    failed = false;
    pending = fetch('/docs/search-index.json').then((response) => {
      if (!response.ok) throw new Error('Search unavailable');
      return response.json();
    }).then((data) => { if (!Array.isArray(data)) throw new Error('Invalid search index'); pages = data; }).catch(() => { failed = true; }).finally(() => { pending = null; render(); });
  };
  const show = () => { dismissed = false; load(); render(); };
  const close = (restore) => { dismissed = true; results.hidden = true; if (restore) { input.focus({ preventScroll: true }); results.hidden = true; dismissed = true; } };
  input.addEventListener('input', show);
  input.addEventListener('focus', show);
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (event.target === input && ['Home', 'End'].includes(event.key)) return;
    if (results.hidden) show();
    const items = Array.from(list.querySelectorAll('a'));
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (current + 1) % items.length : current <= 0 ? items.length - 1 : current - 1;
    items[index].focus();
  });
  search.addEventListener('focusout', (event) => { if (!search.contains(event.relatedTarget)) close(false); });
  document.addEventListener('click', (event) => { if (!search.contains(event.target)) close(false); });
  document.addEventListener('keydown', (event) => {
    const field = event.target.closest('input,textarea,select,[contenteditable="true"]');
    if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !field && !event.ctrlKey && !event.metaKey && !event.altKey)) {
      event.preventDefault();
      input.focus();
      show();
    }
  });
}

function initCopy() {
  document.querySelectorAll('article pre > code').forEach((code, index) => {
    const pre = code.parentElement;
    let block = pre.closest('.code-block');
    if (!block) {
      block = document.createElement('div');
      block.className = 'code-block';
      pre.before(block);
      block.append(pre);
    }
    let header = block.querySelector('.code-header');
    if (!header) { header = document.createElement('div'); header.className = 'code-header'; const label = document.createElement('span'); label.textContent = code.className.replace('language-', '') || 'CODE'; header.append(label); pre.before(header); }
    let button = header.querySelector('.copy-btn');
    if (!button) { button = document.createElement('button'); button.className = 'copy-btn'; header.append(button); }
    button.type = 'button';
    button.textContent = 'Copy';
    button.dataset.copyReady = 'true';
    button.setAttribute('aria-label', `Copy code block ${index + 1}`);
    const status = document.createElement('span');
    status.className = 'copy-status';
    status.setAttribute('role', 'status');
    block.append(status);
    let reset;
    button.addEventListener('click', async () => {
      clearTimeout(reset);
      block.classList.remove('copy-failed');
      try {
        await navigator.clipboard.writeText(code.textContent ?? '');
        button.textContent = 'Copied';
        status.textContent = 'Code copied to clipboard.';
        reset = setTimeout(() => { button.textContent = 'Copy'; status.textContent = ''; }, 2000);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        block.classList.add('copy-failed');
        status.textContent = 'Copy unavailable. The code is selected; copy it with your keyboard or selection menu.';
      }
    });
  });
}

function initToc() {
  const links = Array.from(document.querySelectorAll('[data-toc-nav] a'));
  if (!links.length) { document.querySelector('.docs-toc')?.remove(); document.querySelector('.mobile-toc')?.remove(); return; }
  const headings = links.map((link) => document.getElementById(link.dataset.target)).filter(Boolean);
  const activate = (id) => links.forEach((link) => { const active = link.dataset.target === id; link.classList.toggle('active', active); if (active) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current'); });
  let hash = '';
  try { hash = decodeURIComponent(location.hash.slice(1)); } catch {}
  activate(hash || headings[0]?.id);
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (visible[0]) activate(visible[0].target.id);
  }, { rootMargin: '-155px 0px -55% 0px' });
  headings.forEach((heading) => observer.observe(heading));
}

initTheme();
initNavigation();
initSearch();
initCopy();
initToc();
