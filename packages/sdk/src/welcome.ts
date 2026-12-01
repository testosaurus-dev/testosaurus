const SEEN_KEY = 'testosaurus:welcome-seen';
const DUCKED_KEY = 'testosaurus:welcome-ducked';

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? localStorage : sessionStorage;
  } catch {
    return null;
  }
}

function read(kind: 'local' | 'session', key: string): string | null {
  try {
    return storage(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(kind: 'local' | 'session', key: string): void {
  try {
    storage(kind)?.setItem(key, 'true');
  } catch {}
}

export function isWelcomeSeen(): boolean {
  return read('local', SEEN_KEY) === 'true';
}

export function isWelcomeDucked(): boolean {
  return read('session', DUCKED_KEY) === 'true';
}

export function shouldShowWelcome(): boolean {
  if (!storage('local') || !storage('session')) return false;
  return !isWelcomeSeen() && !isWelcomeDucked();
}

export function markWelcomeSeen(): void {
  write('local', SEEN_KEY);
}

export function markWelcomeDucked(): void {
  write('session', DUCKED_KEY);
}
