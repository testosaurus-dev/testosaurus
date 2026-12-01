// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { keepCurrentInView } from './console-subnav-view';

function nav(client: number, scroll: number, link: { top: number; height: number } | null): HTMLElement {
  const element = document.createElement('nav');
  Object.defineProperty(element, 'clientHeight', { value: client, configurable: true });
  element.scrollTop = scroll;
  if (link) {
    const current = document.createElement('a');
    current.setAttribute('aria-current', 'page');
    Object.defineProperty(current, 'offsetTop', { value: link.top, configurable: true });
    Object.defineProperty(current, 'offsetHeight', { value: link.height, configurable: true });
    element.append(current);
  }
  return element;
}

describe('keepCurrentInView', () => {
  it('scrolls the nav down until the current link ends inside it', () => {
    const element = nav(374, 0, { top: 440, height: 28 });
    keepCurrentInView(element);
    expect(element.scrollTop).toBe(468 - 374);
  });

  it('scrolls the nav up when the current link starts above the visible part', () => {
    const element = nav(374, 200, { top: 120, height: 28 });
    keepCurrentInView(element);
    expect(element.scrollTop).toBe(120);
  });

  it('leaves the scroll alone when the current link is already visible, when there is none and when the nav is not laid out', () => {
    const visible = nav(374, 50, { top: 100, height: 28 });
    keepCurrentInView(visible);
    expect(visible.scrollTop).toBe(50);
    const none = nav(374, 30, null);
    keepCurrentInView(none);
    expect(none.scrollTop).toBe(30);
    const hidden = nav(0, 0, { top: 440, height: 28 });
    keepCurrentInView(hidden);
    expect(hidden.scrollTop).toBe(0);
  });
});
