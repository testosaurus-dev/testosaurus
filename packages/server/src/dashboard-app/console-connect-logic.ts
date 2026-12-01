import { ConnectApiError } from './connect-api';
import type { ConnectLookup, ConnectPendingLookup, ConnectPlace, ConnectProjectOption } from './connect-api';
import { CONNECT_DOMAIN_LIMIT, CONNECT_REQUEST_DOMAIN_MAX, normalizeConnectDomain, normalizeUserCode } from './connect-state';
import { agoText } from './console-issue-model';

export const NO_CHOICE = '';
export const CREATE_CHOICE = 'create';
export const DEFAULT_APP_NAME = 'My app';
export const APP_NAME_MAX = 60;
export const CONFIRM_LABEL = 'I started this request myself';
export const CHOOSE_ONE = 'Choose one to continue.';
export const NO_ADDRESS = "Choose at least one address, or the widget can't send reports.";
export const INVALID_ADDRESS = 'Hosts only, no port or path, no wildcards: app.example.com, localhost';
export const RATE_LIMITED = 'Too many attempts. Try again in a minute.';
export const BAD_CODE = "That doesn't look like a code. It has 8 letters, like BCDF-GHJK.";
export const NO_REQUEST = 'No request has that code. Check your terminal; if your agent showed a new code, enter that one.';
export const CODE_EXPIRED = 'That code expired. Ask your agent to start again.';
export const CODE_USED = 'That code was already used. Ask your agent to start again.';
export const ARCHIVED_ONLY = "Your plan's app limit is reached and your only app is archived. Unarchive or delete it in app settings, then allow again.";

const LOOPBACK_IPV4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const TOR_COUNTRY = 'T1';
const TOR_LABEL = 'the Tor network';
const CODE_LETTERS = 8;
const CODE_GROUP = 4;
const JUST_NOW = 'just now';
const SETTINGS_PATH = 'app settings → install & domains';

export interface HostEntry {
  host: string;
  checked: boolean;
  origin: 'requested' | 'added';
}

export type AppMode = 'single' | 'blocked' | 'choose';

export function isLocalHost(host: string): boolean {
  return host === 'localhost' || host === '0.0.0.0' || host === '::1' || host === '[::1]' || host.endsWith('.localhost') || LOOPBACK_IPV4.test(host);
}

export function requestedHostsAllowedBy(project: ConnectProjectOption, lookup: ConnectPendingLookup): string[] {
  return lookup.app.domains.filter((host) => !isLocalHost(host) && project.domains.includes(host));
}

export function sharesAppName(project: ConnectProjectOption, lookup: ConnectPendingLookup): boolean {
  return lookup.app.name !== null && project.name.toLowerCase() === lookup.app.name.toLowerCase();
}

export function preselectedProjects(lookup: ConnectPendingLookup): ConnectProjectOption[] {
  const byHost = lookup.projects.filter((project) => requestedHostsAllowedBy(project, lookup).length > 0);
  return byHost.length > 0 ? byHost : lookup.projects.filter((project) => sharesAppName(project, lookup));
}

export function appMode(lookup: ConnectPendingLookup): AppMode {
  if (!lookup.canCreate && lookup.projects.length === 0) return 'blocked';
  if (!lookup.canCreate && lookup.projects.length === 1 && lookup.plan.projectLimit === 1) return 'single';
  return 'choose';
}

export function initialChoice(lookup: ConnectPendingLookup): string {
  if (appMode(lookup) === 'single') return lookup.projects[0].id;
  const matching = preselectedProjects(lookup);
  if (matching.length === 1) return matching[0].id;
  return matching.length > 1 || !lookup.canCreate ? NO_CHOICE : CREATE_CHOICE;
}

export function initialName(lookup: ConnectPendingLookup): string {
  const suggested = lookup.suggested;
  return suggested && 'create' in suggested ? suggested.create : lookup.app.name ?? '';
}

export function initialHosts(lookup: ConnectPendingLookup): HostEntry[] {
  return lookup.app.domains.map((host) => ({ host, checked: true, origin: 'requested' }));
}

export function locationsDiffer(lookup: ConnectPendingLookup): boolean {
  const { requester, viewer } = lookup;
  return Boolean(requester.country && viewer.country && requester.country !== viewer.country);
}

export function regionName(code: string): string {
  if (code === TOR_COUNTRY) return TOR_LABEL;
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function placeLabel(place: ConnectPlace): string | null {
  if (place.country === TOR_COUNTRY) return TOR_LABEL;
  const country = place.country ? regionName(place.country) : null;
  if (place.city && country) return `near ${place.city}, ${country}`;
  if (place.city) return `near ${place.city}`;
  return country;
}

export function mismatchLead(lookup: ConnectPendingLookup): string {
  const lead = locationsDiffer(lookup)
    ? `This request came from ${regionName(lookup.requester.country!)}, but you are in ${regionName(lookup.viewer.country!)}.`
    : 'This request seems to come from a different place than your browser.';
  return `${lead} That can be normal if your agent runs on a remote or cloud machine.`;
}

export function ageText(createdAt: string, now: number): string {
  const elapsed = now - Date.parse(createdAt);
  if (!Number.isFinite(elapsed) || elapsed < 60_000) return JUST_NOW;
  return agoText(createdAt, now);
}

export interface OriginPart {
  text: string;
  device: boolean;
}

export function originParts(lookup: ConnectPendingLookup, now: number): OriginPart[] {
  const parts: OriginPart[] = [];
  if (lookup.deviceName) parts.push({ text: `from ${lookup.deviceName}`, device: true });
  const place = placeLabel(lookup.requester);
  if (place) parts.push({ text: place, device: false });
  parts.push({ text: ageText(lookup.createdAt, now), device: false });
  return parts;
}

export function planSentence(lookup: ConnectPendingLookup, who: string, appName: string): string {
  return `Your ${lookup.plan.label} plan includes one app, so ${who} will use “${appName}” and add the addresses below to it.`;
}

export function limitSentence(lookup: ConnectPendingLookup): string {
  return `You've reached your plan's limit of ${lookup.plan.projectLimit} apps, so choose one of them.`;
}

export function appSubLabel(project: ConnectProjectOption, lookup: ConnectPendingLookup): string | null {
  const allowed = requestedHostsAllowedBy(project, lookup);
  if (allowed.length > 0) return `already allows ${allowed.join(', ')}`;
  return sharesAppName(project, lookup) ? 'same name as the app that asked' : null;
}

export function hostSubLabel(entry: HostEntry, existing: readonly string[] | null, who: string): string {
  if (existing === null) return entry.origin === 'added' ? 'added by you' : `requested by ${who}`;
  if (existing.includes(entry.host)) return entry.host === 'localhost' ? 'already allowed · every port' : 'already allowed';
  return entry.origin === 'added' ? 'new · added by you' : `new · requested by ${who}`;
}

export type AddHostResult = { ok: true; entries: HostEntry[] } | { ok: false; error: string };

export function addHost(entries: readonly HostEntry[], raw: string): AddHostResult {
  const host = normalizeConnectDomain(raw);
  if (!host) return { ok: false, error: INVALID_ADDRESS };
  const known = entries.find((entry) => entry.host === host);
  if (known) return { ok: true, entries: entries.map((entry) => (entry === known ? { ...entry, checked: true } : entry)) };
  if (entries.length >= CONNECT_REQUEST_DOMAIN_MAX) return { ok: false, error: `You can add up to ${CONNECT_REQUEST_DOMAIN_MAX} addresses at once.` };
  return { ok: true, entries: [...entries, { host, checked: true, origin: 'added' }] };
}

export interface SubmitInputs {
  mode: AppMode;
  choice: string;
  project: ConnectProjectOption | null;
  hosts: readonly HostEntry[];
  needsConfirm: boolean;
  confirmed: boolean;
}

export interface SubmitState {
  blocked: boolean;
  hint: string;
}

export function submitState(inputs: SubmitInputs): SubmitState {
  const existing = inputs.project?.domains ?? [];
  const ticked = inputs.hosts.filter((entry) => entry.checked).map((entry) => entry.host);
  const total = new Set([...existing, ...ticked]).size;
  let reason = '';
  if (inputs.choice === NO_CHOICE) reason = CHOOSE_ONE;
  else if (total === 0) reason = NO_ADDRESS;
  else if (total > CONNECT_DOMAIN_LIMIT) {
    reason = inputs.project && existing.length >= CONNECT_DOMAIN_LIMIT
      ? `“${inputs.project.name}” already has ${CONNECT_DOMAIN_LIMIT} allowed addresses, the maximum. Remove one in ${SETTINGS_PATH}, then allow again.`
      : `An app can list at most ${CONNECT_DOMAIN_LIMIT} allowed addresses. Untick some, or remove one in ${SETTINGS_PATH}, then allow again.`;
  }
  const needsTick = inputs.needsConfirm && !inputs.confirmed;
  return {
    blocked: inputs.mode === 'blocked' || reason !== '' || needsTick,
    hint: inputs.mode === 'blocked' ? '' : reason || (needsTick ? `Tick “${CONFIRM_LABEL}” to continue.` : '')
  };
}

export interface ApproveFields {
  code: string;
  choice: string;
  name: string;
  hosts: readonly HostEntry[];
  needsConfirm: boolean;
  confirmed: boolean;
  userId: string;
}

export function approveBody(fields: ApproveFields): {
  code: string;
  project: { id: string } | { create: { name: string } };
  domains: string[];
  confirmed_location: boolean;
  user_id: string;
} {
  return {
    code: fields.code,
    project: fields.choice === CREATE_CHOICE ? { create: { name: fields.name.trim() || DEFAULT_APP_NAME } } : { id: fields.choice },
    domains: fields.hosts.filter((entry) => entry.checked).map((entry) => entry.host),
    confirmed_location: fields.needsConfirm && fields.confirmed,
    user_id: fields.userId
  };
}

export type CardFailure =
  | { kind: 'member' }
  | { kind: 'restart' }
  | { kind: 'reload'; notice: string | null }
  | { kind: 'confirm-location' }
  | { kind: 'alert'; text: string };

export function approveFailure(error: unknown): CardFailure {
  if (error instanceof ConnectApiError) {
    switch (error.code) {
      case 'owner_required': return { kind: 'member' };
      case 'account_changed': return { kind: 'restart' };
      case 'not_pending': return { kind: 'reload', notice: null };
      case 'project_limit': return { kind: 'reload', notice: "Your plan's app limit was reached. Choose an existing app." };
      case 'project_changed': return { kind: 'reload', notice: "That app's allowed addresses changed while you were deciding. Check them and allow again." };
      case 'project_not_found':
      case 'project_archived': return { kind: 'reload', notice: 'That app is no longer available. Choose another.' };
      case 'confirm_location': return { kind: 'confirm-location' };
      case 'invalid_domain': return { kind: 'alert', text: `“${String(error.body.domain ?? '')}” is not a valid host. Hosts only, no port or path, no wildcards.` };
      case 'too_many_domains': return { kind: 'alert', text: `An app can list at most ${CONNECT_DOMAIN_LIMIT} allowed addresses. Untick some, or remove one in ${SETTINGS_PATH}, then allow again.` };
      case 'domains_required': return { kind: 'alert', text: NO_ADDRESS };
      default:
        if (error.status === 404) return { kind: 'reload', notice: null };
        if (error.status === 429) return { kind: 'alert', text: RATE_LIMITED };
    }
  }
  return { kind: 'alert', text: "Couldn't allow the request. Try again." };
}

export function denyFailure(error: unknown): CardFailure {
  if (error instanceof ConnectApiError) {
    if (error.code === 'owner_required') return { kind: 'member' };
    if (error.code === 'account_changed') return { kind: 'restart' };
    if (error.code === 'not_pending' || error.status === 404) return { kind: 'reload', notice: null };
    if (error.status === 429) return { kind: 'alert', text: RATE_LIMITED };
  }
  return { kind: 'alert', text: "Couldn't deny the request. Try again." };
}

export type LookupFailure =
  | { kind: 'field'; text: string }
  | { kind: 'alert'; text: string }
  | { kind: 'member' }
  | { kind: 'failed' };

export function lookupFailure(error: unknown): LookupFailure {
  if (error instanceof ConnectApiError) {
    if (error.status === 404 || error.code === 'invalid_code') return { kind: 'field', text: NO_REQUEST };
    if (error.code === 'owner_required') return { kind: 'member' };
    if (error.status === 429) return { kind: 'alert', text: RATE_LIMITED };
  }
  return { kind: 'failed' };
}

export function closedLookupText(status: ConnectLookup['status']): string | null {
  if (status === 'expired') return CODE_EXPIRED;
  if (status === 'unavailable') return CODE_USED;
  return null;
}

export function codeLetters(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LETTERS);
}

export function formatCodeInput(raw: string, deleting = false): string {
  const letters = codeLetters(raw);
  if (letters.length < CODE_GROUP || (letters.length === CODE_GROUP && deleting)) return letters;
  return `${letters.slice(0, CODE_GROUP)}-${letters.slice(CODE_GROUP)}`;
}

export function caretAfter(formatted: string, letterCount: number): number {
  return letterCount >= CODE_GROUP && formatted.includes('-') ? letterCount + 1 : letterCount;
}

export function validateCodeInput(raw: string): string | null {
  return normalizeUserCode(raw) === null ? BAD_CODE : null;
}
