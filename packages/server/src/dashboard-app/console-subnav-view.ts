export function keepCurrentInView(nav: HTMLElement): void {
  const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
  if (!current || nav.clientHeight === 0) return;
  const top = current.offsetTop;
  const bottom = top + current.offsetHeight;
  if (top < nav.scrollTop) nav.scrollTop = top;
  else if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight;
}
