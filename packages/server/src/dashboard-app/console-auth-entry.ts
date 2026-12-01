import type { AuthNotice } from './console-auth-flow';
import { SIGNED_OUT_PARAM, takeSessionEnded } from './console-front';
import { documentTitle, readConsoleLocation } from './console-routes';

export const TITLE_SUFFIX = ' · Testosaurus';

const EMAIL_CONFIRMED_PARAM = 'emailConfirmed';
const AUTH_PARAM = 'auth';
const CODE_PARAM = 'code';
const STRIPPED_PARAMS: ReadonlyArray<string> = [SIGNED_OUT_PARAM, EMAIL_CONFIRMED_PARAM, AUTH_PARAM];
const SIGNED_OUT = "You're signed out.";
const SESSION_ENDED = 'Your session ended. Sign in to pick up where you were.';
const EMAIL_CONFIRMED = 'Email confirmed. Sign in to continue.';
const ISSUE_TARGET = 'this issue';

export interface AddressEntry {
  note: AuthNotice | null;
  accessCode: string | null;
  startOnSignUp: boolean;
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function takeParams(names: ReadonlyArray<string>): Map<string, string> {
  const { pathname, search, hash } = window.location;
  const taken = new Map<string, string>();
  if (search.length < 2) return taken;
  const kept: string[] = [];
  for (const pair of search.slice(1).split('&')) {
    const equals = pair.indexOf('=');
    const name = equals < 0 ? pair : pair.slice(0, equals);
    if (!names.includes(name)) {
      kept.push(pair);
      continue;
    }
    if (!taken.has(name)) taken.set(name, equals < 0 ? '' : decoded(pair.slice(equals + 1)));
  }
  if (taken.size > 0) window.history.replaceState(window.history.state, '', `${pathname}${kept.length > 0 ? `?${kept.join('&')}` : ''}${hash}`);
  return taken;
}

function deepLinkTarget(): string | null {
  const location = readConsoleLocation(window.location.href);
  if (location.page === 'not-found') return null;
  if (location.id) return ISSUE_TARGET;
  if (location.page === 'inbox') return null;
  return documentTitle(location, null, { narrow: location.section === null }).replace(TITLE_SUFFIX, '');
}

export function readAddressEntry(): AddressEntry {
  const ended = takeSessionEnded();
  const code = new URLSearchParams(window.location.search).get(CODE_PARAM);
  const taken = takeParams(STRIPPED_PARAMS);
  let text: string | null = null;
  if (taken.get(SIGNED_OUT_PARAM) === '1') text = SIGNED_OUT;
  else if (ended) text = SESSION_ENDED;
  else {
    const target = deepLinkTarget();
    if (target !== null) text = `Sign in to open ${target}.`;
    else if (taken.get(EMAIL_CONFIRMED_PARAM) === '1') text = EMAIL_CONFIRMED;
  }
  return {
    note: text === null ? null : { text, tone: 'status' },
    accessCode: code,
    startOnSignUp: taken.get(AUTH_PARAM) === 'signup' || code !== null
  };
}
