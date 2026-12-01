// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CONSOLE_VOCABULARY } from './console-routes';
import {
  parseDashboardRoute,
  readDashboardRoute,
  serializeDashboardRoute,
  setRouteChangeListener,
  setRouteVocabulary,
  updateSettingsSection,
  writeDashboardRoute,
} from './navigation';
import type { DashboardRoute } from './navigation';

function at(search: string): void {
  window.history.replaceState({}, '', `/dashboard/${search}`);
}

const legacyUrls = ['', '?view=overview', '?view=inbox', '?view=settings&section=install', '?view=workspace', '?view=settings&section=installation&project=p1', '?view=submissions&q=x&severity=high&id=r1', '?view=home&section=installation'];

describe('route vocabulary hook', () => {
  beforeEach(() => {
    setRouteVocabulary(null);
    setRouteChangeListener(null);
    at('');
  });

  afterEach(() => {
    setRouteVocabulary(null);
    setRouteChangeListener(null);
  });

  it('changes nothing without a vocabulary', () => {
    for (const search of legacyUrls) {
      at(search);
      expect(readDashboardRoute()).toEqual(parseDashboardRoute(window.location.href));
      const route: DashboardRoute = { ...readDashboardRoute(), view: 'insights', section: 'ai', id: 'r2' };
      const expected = serializeDashboardRoute(route, window.location.href);
      writeDashboardRoute(route);
      expect(window.location.href).toBe(expected);
    }
    at('?view=overview');
    expect(readDashboardRoute().view).toBe('submissions');
  });

  it('pushes one entry for a settings section on the home view without a vocabulary', () => {
    at('?view=home');
    const before = window.history.length;
    updateSettingsSection('installation');
    expect(window.history.length).toBe(before + 1);
    expect(new URL(window.location.href).searchParams.get('view')).toBe('home');
  });

  it('reads and writes console URLs once the vocabulary is set', () => {
    setRouteVocabulary(CONSOLE_VOCABULARY);
    at('?view=settings&section=install');
    expect(readDashboardRoute()).toMatchObject({ view: 'settings', section: 'installation' });
    let before = window.history.length;
    const href = window.location.href;
    updateSettingsSection('installation');
    expect(window.history.length).toBe(before);
    expect(window.location.href).toBe(href);

    at('?view=settings&section=alerts');
    before = window.history.length;
    const alertsHref = window.location.href;
    updateSettingsSection('general');
    expect(window.history.length).toBe(before);
    expect(window.location.href).toBe(alertsHref);

    setRouteVocabulary(null);
    at('?view=settings&section=install');
    expect(readDashboardRoute()).toMatchObject({ view: 'settings', section: 'install' });
    at('?view=overview');
    expect(readDashboardRoute().view).toBe('submissions');
  });

  it('carries a settings section through a non-settings page', () => {
    setRouteVocabulary(CONSOLE_VOCABULARY);
    at('?view=overview');
    let before = window.history.length;
    updateSettingsSection('installation');
    expect(window.history.length).toBe(before);
    expect(new URL(window.location.href).search).toBe('?view=overview&section=installation');
    expect(readDashboardRoute().section).toBe('installation');

    at('?view=overview');
    before = window.history.length;
    updateSettingsSection('installation', { replace: true });
    expect(window.history.length).toBe(before);
    expect(new URL(window.location.href).search).toBe('?view=overview&section=installation');

    at('?view=inbox&id=r1');
    updateSettingsSection('ai');
    expect(readDashboardRoute()).toMatchObject({ view: 'submissions', section: 'ai', id: 'r1' });
  });
});
