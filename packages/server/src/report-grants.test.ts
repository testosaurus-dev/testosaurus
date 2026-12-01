import { describe, expect, it, vi } from 'vitest';
import { signAssetToken } from './asset-tokens';
import {
  REPORT_GRANT_TTL_SECONDS,
  UPLOAD_KIND_FOR,
  issueUploadTicket,
  readUploadTicket,
  reportGrantExpiry,
  reportGrantMatches,
  signReportGrant,
  uploadRef
} from './report-grants';

const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const CSID = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';
const OTHER_CSID = '0a1b2c3d-5d4a-4e6b-9a7c-1b2c3d4e5f60';

describe('report grants', () => {
  it('expires fifteen minutes after issue', () => {
    expect(REPORT_GRANT_TTL_SECONDS).toBe(900);
    expect(reportGrantExpiry(NOW)).toBe(Math.floor(NOW / 1000) + 900);
  });

  it('maps attachment kinds to upload kinds', () => {
    expect(UPLOAD_KIND_FOR).toEqual({ screenshot: 'shots', replay: 'replays' });
  });

  it('builds refs per kind', () => {
    expect(uploadRef('shots', 'demo', 'abc')).toBe('shots/demo/abc.png');
    expect(uploadRef('replays', 'demo', 'abc')).toBe('replays/demo/abc.json');
  });

  it('round-trips a grant for its project and clientSubmissionId', async () => {
    const exp = reportGrantExpiry(NOW);
    const grant = await signReportGrant(SECRET, 'demo', CSID, exp);
    expect(grant).toMatch(/^\d{10}\.[0-9a-f]{64}$/);
    expect(await reportGrantMatches(SECRET, 'demo', CSID, grant, NOW)).toBe(true);
  });

  it('rejects a grant for another project, clientSubmissionId or secret', async () => {
    const grant = await signReportGrant(SECRET, 'demo', CSID, reportGrantExpiry(NOW));
    expect(await reportGrantMatches(SECRET, 'other', CSID, grant, NOW)).toBe(false);
    expect(await reportGrantMatches(SECRET, 'demo', OTHER_CSID, grant, NOW)).toBe(false);
    expect(await reportGrantMatches('another-secret-0123456789abcdefghij', 'demo', CSID, grant, NOW)).toBe(false);
  });

  it('rejects an expired grant', async () => {
    const grant = await signReportGrant(SECRET, 'demo', CSID, reportGrantExpiry(NOW));
    expect(await reportGrantMatches(SECRET, 'demo', CSID, grant, NOW + 901_000)).toBe(false);
    expect(await reportGrantMatches(SECRET, 'demo', CSID, grant, NOW + 899_000)).toBe(true);
  });

  it('rejects a tampered or malformed grant', async () => {
    const grant = await signReportGrant(SECRET, 'demo', CSID, reportGrantExpiry(NOW));
    const [exp, mac] = grant.split('.');
    expect(await reportGrantMatches(SECRET, 'demo', CSID, `${Number(exp) + 1}.${mac}`, NOW)).toBe(false);
    expect(await reportGrantMatches(SECRET, 'demo', CSID, `${exp}.${mac.replace(/.$/, mac.endsWith('0') ? '1' : '0')}`, NOW)).toBe(false);
    expect(await reportGrantMatches(SECRET, 'demo', CSID, 'not-a-grant', NOW)).toBe(false);
    expect(await reportGrantMatches(SECRET, 'demo', CSID, '', NOW)).toBe(false);
    expect(await reportGrantMatches(SECRET, 'demo', CSID, `${exp}.${mac.toUpperCase()}`, NOW)).toBe(false);
  });

  it('fails closed for an empty or undefined secret before any HMAC is computed', async () => {
    const grant = await signReportGrant(SECRET, 'demo', CSID, reportGrantExpiry(NOW));
    const importKey = vi.spyOn(crypto.subtle, 'importKey');
    expect(await reportGrantMatches('', 'demo', CSID, grant, NOW)).toBe(false);
    expect(await reportGrantMatches(undefined, 'demo', CSID, grant, NOW)).toBe(false);
    expect(importKey).not.toHaveBeenCalled();
    importKey.mockRestore();
  });
});

describe('upload tickets', () => {
  const exp = reportGrantExpiry(NOW);

  it('round-trips a ticket and returns the ref bound to the route kind and project', async () => {
    const { ref, ticket } = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    expect(ref).toMatch(/^shots\/demo\/[0-9a-f-]{36}\.png$/);
    expect(await readUploadTicket(SECRET, 'shots', 'demo', ticket, NOW)).toEqual({ ref, clientSubmissionId: CSID, projectBackstop: false });
  });

  it('names replay refs with json', async () => {
    const { ref, ticket } = await issueUploadTicket(SECRET, 'replays', 'demo', CSID, exp, true);
    expect(ref).toMatch(/^replays\/demo\/[0-9a-f-]{36}\.json$/);
    expect((await readUploadTicket(SECRET, 'replays', 'demo', ticket, NOW))?.ref).toBe(ref);
  });

  it('issues a distinct ref per ticket', async () => {
    const first = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    const second = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    expect(first.ref).not.toBe(second.ref);
  });

  it('round-trips the backstop flag', async () => {
    const on = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, true);
    const off = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    expect((await readUploadTicket(SECRET, 'shots', 'demo', on.ticket, NOW))?.projectBackstop).toBe(true);
    expect((await readUploadTicket(SECRET, 'shots', 'demo', off.ticket, NOW))?.projectBackstop).toBe(false);
  });

  it('rejects a ticket for another project or the other kind', async () => {
    const { ticket } = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    expect(await readUploadTicket(SECRET, 'shots', 'other', ticket, NOW)).toBeNull();
    expect(await readUploadTicket(SECRET, 'replays', 'demo', ticket, NOW)).toBeNull();
  });

  it('rejects an expired ticket', async () => {
    const { ticket } = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    expect(await readUploadTicket(SECRET, 'shots', 'demo', ticket, NOW + 901_000)).toBeNull();
  });

  it('rejects a ticket with a tampered mac, id, clientSubmissionId, expiry or backstop flag', async () => {
    const { ticket } = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, true);
    const [id, csid, expText, flag, mac] = ticket.split('.');
    const otherId = id.replace(/^./, id.startsWith('a') ? 'b' : 'a');
    const forged = [
      [id, csid, expText, flag, mac.replace(/.$/, mac.endsWith('0') ? '1' : '0')],
      [otherId, csid, expText, flag, mac],
      [id, OTHER_CSID, expText, flag, mac],
      [id, csid, String(Number(expText) + 60), flag, mac],
      [id, csid, expText, '0', mac]
    ].map((parts) => parts.join('.'));
    for (const value of forged) expect(await readUploadTicket(SECRET, 'shots', 'demo', value, NOW)).toBeNull();
  });

  it('rejects malformed tickets', async () => {
    for (const value of ['', 'x', 'a.b.c.d.e', `${CSID}.${CSID}.123.1.${'0'.repeat(64)}`, 'a.b.c.d.e.f']) {
      expect(await readUploadTicket(SECRET, 'shots', 'demo', value, NOW)).toBeNull();
    }
  });

  it('fails closed for an empty or undefined secret before any HMAC is computed', async () => {
    const { ticket } = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    const importKey = vi.spyOn(crypto.subtle, 'importKey');
    expect(await readUploadTicket('', 'shots', 'demo', ticket, NOW)).toBeNull();
    expect(await readUploadTicket(undefined, 'shots', 'demo', ticket, NOW)).toBeNull();
    expect(importKey).not.toHaveBeenCalled();
    importKey.mockRestore();
  });

  it('keeps grants, tickets and asset tokens apart', async () => {
    const grant = await signReportGrant(SECRET, 'demo', CSID, exp);
    const { ref, ticket } = await issueUploadTicket(SECRET, 'shots', 'demo', CSID, exp, false);
    expect(await readUploadTicket(SECRET, 'shots', 'demo', grant, NOW)).toBeNull();
    expect(await reportGrantMatches(SECRET, 'demo', CSID, ticket, NOW)).toBe(false);
    const assetToken = await signAssetToken(SECRET, ref, exp * 1000);
    expect(await readUploadTicket(SECRET, 'shots', 'demo', assetToken, NOW)).toBeNull();
  });
});
