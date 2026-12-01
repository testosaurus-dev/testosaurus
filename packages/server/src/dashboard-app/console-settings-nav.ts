import { SECTION_GROUP_LABELS, SETTINGS_SECTIONS, consoleHref, subNavOf } from './console-routes';
import type { ConsoleLocation, ConsoleSection, SectionGroup } from './console-routes';
import { el } from './dom';

export interface SettingsNavState {
  location: ConsoleLocation;
  href: string;
  appName: string | null;
  narrow: boolean;
}

export interface SettingsNav {
  element: HTMLElement;
  update(state: SettingsNavState): void;
}

const GROUPS: ReadonlyArray<SectionGroup> = ['app', 'account', 'you'];

export function groupLabel(group: SectionGroup, appName: string | null): string {
  if (group === 'app' && appName) return `${SECTION_GROUP_LABELS.app} · ${appName}`;
  return SECTION_GROUP_LABELS[group];
}

export function createSettingsNav(): SettingsNav {
  const links = new Map<ConsoleSection, HTMLAnchorElement>();
  const eyebrows = new Map<SectionGroup, HTMLElement>();
  const groups = GROUPS.map((group) => {
    const eyebrow = el('p', { class: 'ui-eyebrow cx-subnav-eyebrow', id: `cx-subnav-${group}`, text: SECTION_GROUP_LABELS[group] });
    eyebrows.set(group, eyebrow);
    const items = SETTINGS_SECTIONS.filter((spec) => spec.group === group).map((spec) => {
      const link = el('a', { class: 'cx-subnav-link', 'data-cx-nav': '', 'data-section': spec.section, text: spec.label });
      links.set(spec.section, link);
      return el('li', {}, [link]);
    });
    const list = el('ul', {}, items);
    list.setAttribute('aria-labelledby', eyebrow.id);
    return el('div', { class: 'cx-subnav-group' }, [eyebrow, list]);
  });
  const element = el('nav', { class: 'cx-subnav', 'aria-label': 'Settings sections' }, groups);

  return {
    element,
    update(state) {
      const current = subNavOf(state.location, { narrow: state.narrow });
      for (const [section, link] of links) {
        link.setAttribute('href', consoleHref({ page: 'settings', section }, state.href));
        if (section === current) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
      for (const [group, eyebrow] of eyebrows) {
        const label = groupLabel(group, state.appName);
        eyebrow.textContent = label;
        if (group === 'app' && state.appName) eyebrow.setAttribute('title', label);
        else eyebrow.removeAttribute('title');
      }
    }
  };
}
