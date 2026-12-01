const WORDED: ReadonlyArray<readonly [string, string]> = [
  ['Saved · ready for a proposal or external agent prompt.', 'Saved · your agent reads these notes.'],
  ['Unsaved · save or discard before copying or starting a fix.', 'Unsaved · save or discard these notes.'],
  ['Not loaded · retry to continue.', 'Notes not loaded · retry to continue.'],
  ['Developer guidance could not be loaded', "Couldn't load the notes."],
  ['Could not load guidance. Please retry.', "Couldn't load the notes. Try again."],
  ['This issue was merged. Guidance on the current issue', 'This issue was merged. Notes on the current issue'],
  ['not applied to new runs', 'not used by new runs']
];
const PLAIN = /guidance/gi;
const SKIPPED = 'textarea, pre, script, style';

function reworded(value: string): string {
  let next = value;
  for (const [from, to] of WORDED) if (next.includes(from)) next = next.replace(from, to);
  return next.replace(PLAIN, (match) => (match[0] === 'G' ? 'Notes' : 'notes'));
}

function collect(node: Node, found: Text[]): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) found.push(child as Text);
    else if (child.nodeType === 1) collect(child, found);
  }
}

function sweep(root: Node): void {
  const nodes: Text[] = [];
  collect(root, nodes);
  for (const node of nodes) {
    if (node.parentElement?.closest(SKIPPED)) continue;
    const value = node.nodeValue ?? '';
    const next = reworded(value);
    if (next !== value) node.nodeValue = next;
  }
}

function sweepAttributes(root: Element): void {
  for (const node of [root, ...root.querySelectorAll('[aria-label], [placeholder]')]) {
    if (node.matches('textarea')) continue;
    for (const name of ['aria-label']) {
      const value = node.getAttribute(name);
      if (value !== null && reworded(value) !== value) node.setAttribute(name, reworded(value));
    }
  }
}

export function rewordNotesPanel(panel: Element): () => void {
  const run = (): void => {
    sweep(panel);
    sweepAttributes(panel);
  };
  run();
  if (typeof MutationObserver === 'undefined') return () => undefined;
  const observer = new MutationObserver(run);
  observer.observe(panel, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}
