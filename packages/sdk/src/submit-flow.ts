import type { AttachmentKind, ContextSnapshot, ReporterContact, ReportGrant, ScreenshotStatus, SubmitPayload } from '@testosaurus/shared';
import { getConsentState, type ConsentState } from './consent';
import { captureContext } from './context';
import { getConsoleEntries } from './consoleRing';
import { enqueue, holdFlush, isOffline } from './queue';
import { getReplayBlob, getLatestReplaySegmentBlob, clearReplay, startReplay, trimReplayToLatestSegment } from './replay';
import { getReplayConsent, type ReplayConsentState } from './replayConsent';
import { getActiveConsent, type ActiveConsentState } from './activeConsent';
import { captureScreenshot } from './screenshot';
import type { Transport } from './transport';
import { classifyRejection } from './transport';
import type { TurnstileHandle } from './turnstile';
import type { SdkMode, SubmitResult } from './sdk-types';

const REPLAY_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

export function isCaptureAllowed(
  mode: SdkMode,
  activeConsent: ActiveConsentState,
  consentState: ConsentState,
  replayConsentState: ReplayConsentState
): { screenshot: boolean; replay: boolean } {
  if (mode === 'active') {
    return { screenshot: activeConsent === 'granted', replay: activeConsent === 'granted' };
  }
  return { screenshot: consentState === 'granted', replay: replayConsentState === 'granted' };
}

interface Evidence {
  context: ContextSnapshot;
  screenshot: string | null;
  replay: Blob | null;
}

async function captureEvidence(mode: SdkMode, captures: boolean): Promise<Evidence> {
  const context: ContextSnapshot = captureContext(getConsoleEntries());
  const capture = captures ? isCaptureAllowed(mode, getActiveConsent(), getConsentState(), getReplayConsent()) : { screenshot: false, replay: false };
  let screenshot: string | null = null;
  let replay: Blob | null = null;
  if (capture.screenshot) {
    let failure: ScreenshotStatus = 'capture_failed';
    screenshot = await captureScreenshot((status) => {
      failure = status;
    });
    if (!screenshot) context.screenshotStatus = failure;
  }
  if (capture.replay) {
    const blob = getReplayBlob();
    if (blob) replay = blob.size > REPLAY_UPLOAD_MAX_BYTES ? (getLatestReplaySegmentBlob() ?? blob) : blob;
  }
  return { context, screenshot, replay };
}

function attachmentKinds(evidence: Evidence): AttachmentKind[] {
  return [...(evidence.screenshot ? (['screenshot'] as const) : []), ...(evidence.replay ? (['replay'] as const) : [])];
}

function withoutUploads(payload: SubmitPayload, evidence: Evidence): SubmitPayload {
  if (evidence.replay) trimReplayToLatestSegment();
  if (!evidence.screenshot) return payload;
  return { ...payload, context: { ...payload.context, screenshotStatus: 'upload_failed' } };
}

async function uploadScreenshotEvidence(transport: Transport, dataUrl: string, ticket: string | undefined): Promise<Pick<ContextSnapshot, 'screenshotRef' | 'screenshotStatus'>> {
  try {
    if (!ticket) throw new Error('no upload ticket for the screenshot');
    return { screenshotRef: await transport.uploadScreenshot(dataUrl, ticket), screenshotStatus: 'ok' };
  } catch (error) {
    console.warn('[testosaurus] Screenshot upload failed; the report is sent without it.', error);
    return { screenshotStatus: 'upload_failed' };
  }
}

async function tryUploadReplay(transport: Transport, blob: Blob, ticket: string | undefined, mode: SdkMode): Promise<string | undefined> {
  try {
    if (!ticket) throw new Error('no upload ticket for the replay');
    const ref = await transport.uploadReplay(blob, ticket);
    clearReplay();
    if (isCaptureAllowed(mode, getActiveConsent(), getConsentState(), getReplayConsent()).replay) void startReplay(true);
    return ref;
  } catch (error) {
    trimReplayToLatestSegment();
    console.warn('[testosaurus] Session replay upload failed; the report is sent without it.', error);
  }
  return undefined;
}

function buildPayloadText(raw: string, selectedTags: string[]): string {
  return selectedTags.length > 0 ? `${raw}\n\n[tags: ${selectedTags.join(', ')}]` : raw;
}

export const LINK_ONLY_MESSAGE = 'Add a few words about what went wrong.';

const QUOTA_MESSAGE = 'Thanks \u2014 the report couldn\u2019t be delivered right now.';
const VERIFY_MESSAGE = "We couldn't verify this browser. Please try again.";
const RATE_LIMITED_MESSAGE = 'Too many reports - try again in a minute.';
const GENERIC_MESSAGE = "Couldn't send this report right now. Your text is still here.";
const BOT_PROTECTION_HINT = 'bot protection did not accept this browser; check the project sitekey and that challenges.cloudflare.com is reachable.';

export function isLinkOnly(raw: string, selectedTags: string[]): boolean {
  return /^https?:\/\/\S+$/.test(buildPayloadText(raw, selectedTags).trim());
}

function newSubmissionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function developerHint(status: number, code: string | undefined): string | null {
  if (code === 'domain_mismatch') return "add this site's host to the allowed addresses in settings → install & domains.";
  if (code === 'verification_required' || code === 'verification_failed') return BOT_PROTECTION_HINT;
  if (code === 'link_only') return 'the report text was only a link.';
  if (status === 401) return 'check the apiKey passed to init.';
  if (status === 404) return 'the project was not found; check the apiKey.';
  if (status === 413 || code === 'too_large') return 'the report was too large to accept.';
  return null;
}

function warnVerificationUnavailable(turnstile: TurnstileHandle): void {
  const reason = turnstile.failed
    ? 'bot protection did not load; check the project sitekey and that the page allows frames from the Testosaurus endpoint (CSP frame-src).'
    : turnstile.lastError
      ? `bot protection reported: ${turnstile.lastError}`
      : 'bot protection returned no token.';
  console.warn('[testosaurus] could not get a verification token;', reason);
}

function queueReport(payload: SubmitPayload): SubmitResult {
  if (enqueue(payload) === 0) return { ok: false, reason: GENERIC_MESSAGE };
  return isOffline() ? { ok: true, queued: true } : { ok: true, queued: true, retrying: true };
}

function resolveSubmitFailure(err: unknown, payload: SubmitPayload): SubmitResult {
  const { status, code } = err as { status?: number; code?: string };
  if (typeof status === 'number') {
    const hint = developerHint(status, code);
    console.warn('[testosaurus] report rejected', status, code, err, ...(hint ? [hint] : []));
  } else {
    console.warn('[testosaurus] could not reach the server; the report is saved and will send when the connection returns.', err);
  }
  switch (classifyRejection(err)) {
    case 'quota':
      return { ok: false, reason: QUOTA_MESSAGE };
    case 'rate_limited':
      return { ok: false, reason: RATE_LIMITED_MESSAGE };
    case 'verification':
      return { ok: false, reason: VERIFY_MESSAGE };
    case 'invalid':
      return { ok: false, reason: code === 'link_only' ? LINK_ONLY_MESSAGE : GENERIC_MESSAGE };
    case 'transient':
      return queueReport(payload);
  }
}

async function submitOrQueue(transport: Transport, payload: SubmitPayload, token: string): Promise<SubmitResult> {
  try {
    await transport.submit(payload, token);
    return { ok: true };
  } catch (err) {
    return resolveSubmitFailure(err, payload);
  }
}

export interface SubmitFlowOptions {
  raw: string;
  selectedTags: string[];
  mode: SdkMode;
  turnstile: TurnstileHandle;
  transport: Transport;
  captures?: boolean;
  reporter?: ReporterContact;
}

async function deliverWithUploads(options: SubmitFlowOptions, evidence: Evidence, payload: SubmitPayload, clientSubmissionId: string, token: string): Promise<SubmitResult> {
  const { transport } = options;
  let granted: ReportGrant;
  try {
    granted = await transport.requestGrant(token, clientSubmissionId, attachmentKinds(evidence));
  } catch (err) {
    return resolveSubmitFailure(err, withoutUploads(payload, evidence));
  }
  const context: ContextSnapshot = { ...payload.context };
  if (evidence.screenshot) Object.assign(context, await uploadScreenshotEvidence(transport, evidence.screenshot, granted.tickets.screenshot));
  if (evidence.replay) context.replayRef = await tryUploadReplay(transport, evidence.replay, granted.tickets.replay, options.mode);
  const uploaded: SubmitPayload = { ...payload, context };
  try {
    await transport.submit({ ...uploaded, grant: granted.grant });
    return { ok: true };
  } catch (err) {
    return resolveSubmitFailure(err, uploaded);
  }
}

async function deliverReport(options: SubmitFlowOptions): Promise<SubmitResult> {
  const evidence = await captureEvidence(options.mode, options.captures !== false);
  const clientSubmissionId = newSubmissionId();
  const payload: SubmitPayload = { raw: buildPayloadText(options.raw, options.selectedTags), context: evidence.context, clientSubmissionId, ...(options.reporter ? { reporter: options.reporter } : {}) };
  if (isOffline()) return queueReport(withoutUploads(payload, evidence));
  options.turnstile.reset();
  const token = await options.turnstile.getToken();
  if (!token) {
    if (isOffline()) return queueReport(withoutUploads(payload, evidence));
    warnVerificationUnavailable(options.turnstile);
    return { ok: false, reason: VERIFY_MESSAGE };
  }
  if (attachmentKinds(evidence).length === 0) return submitOrQueue(options.transport, payload, token);
  return deliverWithUploads(options, evidence, payload, clientSubmissionId, token);
}

export async function submitFlow(options: SubmitFlowOptions): Promise<SubmitResult> {
  const release = holdFlush();
  try {
    return await deliverReport(options);
  } finally {
    release();
  }
}
