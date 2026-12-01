import type { EventType, eventWithTime } from 'rrweb';
import { sanitizeUrl } from '@testosaurus/shared';
import { getReplayConsent } from './replayConsent';
import { loadRecord } from './vendor';

export const MAX_EVENTS = 6000;
export const REPLAY_BYTE_BUDGET = 8 * 1024 * 1024;

const MASK_TEXT_SELECTOR = '[contenteditable]:not([contenteditable="false"]), [data-testosaurus-mask]';
const BLOCK_SELECTOR = '#testosaurus-root, [data-testosaurus-block], input[type="hidden"], select';
const META_EVENT_TYPE: EventType.Meta = 4;

interface Segment {
  events: eventWithTime[];
  bytes: number;
}

let stopFn: (() => void) | null = null;
let starting = false;
let segments: Segment[] = [];
let session = 0;

function eventCount(): number {
  return segments.reduce((total, segment) => total + segment.events.length, 0);
}

function byteCount(): number {
  return segments.reduce((total, segment) => total + segment.bytes, 0);
}

function redactPageAddress(event: eventWithTime): eventWithTime {
  if (event.type !== META_EVENT_TYPE) return event;
  return { ...event, data: { ...event.data, href: sanitizeUrl(event.data.href) } };
}

function buffer(recorded: eventWithTime): void {
  const event = redactPageAddress(recorded);
  const bytes = JSON.stringify(event).length;
  const current = segments[segments.length - 1];
  if (event.type === META_EVENT_TYPE || !current) segments = [...segments.slice(-1), { events: [event], bytes }];
  else {
    current.events.push(event);
    current.bytes += bytes;
  }
  while (segments.length > 1 && (eventCount() > MAX_EVENTS || byteCount() > REPLAY_BYTE_BUDGET)) segments = segments.slice(1);
}

function serialize(events: eventWithTime[]): Blob | null {
  if (events.length === 0) return null;
  return new Blob([JSON.stringify(events)], { type: 'application/json' });
}

export async function startReplay(enabled = getReplayConsent() === 'granted'): Promise<void> {
  if (stopFn || starting || !enabled) return;
  const recordingSession = ++session;
  starting = true;
  let record: Awaited<ReturnType<typeof loadRecord>>;
  try {
    record = await loadRecord();
  } catch (error) {
    console.warn('[testosaurus] Session replay could not be loaded; recording is off and reports are sent without it.', error);
    return;
  } finally {
    if (recordingSession === session) starting = false;
  }
  if (recordingSession !== session) return;
  try {
    stopFn = record({
      emit: (event: eventWithTime) => {
        if (recordingSession !== session) return;
        buffer(event);
      },
      maskAllInputs: true,
      maskInputOptions: { password: true },
      maskTextSelector: MASK_TEXT_SELECTOR,
      blockSelector: BLOCK_SELECTOR,
      checkoutEveryNms: 60_000,
      checkoutEveryNth: MAX_EVENTS / 2
    }) ?? null;
  } catch (error) {
    console.warn('[testosaurus] Session replay could not start; recording is off and reports are sent without it.', error);
  }
}

export function stopReplay(): void {
  session += 1;
  starting = false;
  if (stopFn) {
    stopFn();
    stopFn = null;
  }
}

export function getReplayEvents(): eventWithTime[] {
  return segments.flatMap((segment) => segment.events);
}

export function clearReplay(): void {
  segments = [];
  stopReplay();
}

export function trimReplayToLatestSegment(): void {
  segments = segments.slice(-1);
}

export function getReplayBlob(): Blob | null {
  return serialize(getReplayEvents());
}

export function getLatestReplaySegmentBlob(): Blob | null {
  return serialize(segments[segments.length - 1]?.events ?? []);
}
