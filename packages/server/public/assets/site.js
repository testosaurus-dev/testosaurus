(function captureSource() {
  const src = new URLSearchParams(location.search).get('src');
  if (!src) return;
  try {
    localStorage.setItem('testosaurus_src', src);
  } catch (err) {
    void err;
  }
})();

window.TestoNav = {
  initMobileMenu() {
    const toggle = document.querySelector('[data-nav-toggle]');
    const links = document.querySelector('[data-nav-links]');
    if (!toggle || !links) return;
    toggle.addEventListener('click', () => {
      links.classList.toggle('open');
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!expanded));
    });
  },
  initScrollState() {
    const nav = document.querySelector('.nav');
    if (!nav) return;
    const threshold = 50;
    let ticking = false;
    const update = () => {
      nav.classList.toggle('scrolled', window.scrollY > threshold);
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        requestAnimationFrame(update);
        ticking = true;
      }
    }, { passive: true });
    update();
  },
  initSearch() {
    const button = document.querySelector('[data-search-trigger]');
    if (!button) return;
    const openSearch = () => {
      const onDocs = location.pathname.startsWith('/docs');
      if (onDocs) {
        const input = document.querySelector('[data-search-input]');
        if (input) { input.focus(); return; }
      }
      location.href = '/docs/';
    };
    button.addEventListener('click', openSearch);
    document.addEventListener('keydown', (ev) => {
      const target = ev.target;
      const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const meta = ev.metaKey || ev.ctrlKey;
      if (meta && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        openSearch();
        return;
      }
      if (ev.key === '/' && !inField && !meta) {
        ev.preventDefault();
        openSearch();
      }
    });
  },
  initPointTracking() {
    const arm = document.querySelector('.testo-point-arm');
    if (!arm) return;
    const fab = document.querySelector('#testosaurus-root')?.shadowRoot?.querySelector('#fab') ?? null;
    const fabCenter = () => {
      if (fab) {
        const rect = fab.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
      return { x: window.innerWidth - 44, y: window.innerHeight - 44 };
    };
    const pivot = { x: 169 / 299, y: 148 / 331 };
    const tip = { x: 290 / 299, y: 150 / 331 };
    const base = Math.atan2(tip.y - pivot.y, tip.x - pivot.x);
    let ticking = false;
    const update = () => {
      ticking = false;
      const rect = arm.getBoundingClientRect();
      const pivotX = rect.left + rect.width * pivot.x;
      const pivotY = rect.top + rect.height * pivot.y;
      const target = fabCenter();
      const aim = Math.atan2(target.y - pivotY, target.x - pivotX);
      const delta = Math.max(-0.61, Math.min(0.61, aim - base + 0.1));
      arm.style.transform = `rotate(${delta}rad)`;
    };
    const request = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
  }
};

window.TestoCopy = {
  attachAll() {
    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.closest('.code-block')?.querySelector('code');
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code.textContent ?? '');
          btn.textContent = 'Copied';
          setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
        } catch {
          btn.textContent = 'Copy failed';
        }
      });
    });
  }
};

window.TestoNav.initMobileMenu();
window.TestoNav.initScrollState();
window.TestoNav.initSearch();
window.TestoNav.initPointTracking();
window.TestoCopy.attachAll();
