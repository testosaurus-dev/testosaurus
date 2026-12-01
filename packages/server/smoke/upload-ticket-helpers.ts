import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface TicketedUploads {
  clientSubmissionId: string;
  grant: string;
  screenshotRef?: string;
  replayRef?: string;
}

interface Attachments {
  screenshot?: Buffer;
  replay?: unknown;
}

export async function uploadWithTickets(page: Page, token: string, origin: string, attachments: Attachments, ip?: string): Promise<TicketedUploads> {
  const visitor = ip ? { 'cf-connecting-ip': ip } : {};
  const clientSubmissionId = crypto.randomUUID();
  const kinds = [...(attachments.screenshot ? ['screenshot'] : []), ...(attachments.replay !== undefined ? ['replay'] : [])];
  const granted = await page.request.post('/api/report-grant', {
    headers: { 'x-api-key': token, origin, ...visitor },
    data: { turnstileToken: 'test-token', clientSubmissionId, attachments: kinds }
  });
  expect(granted.status(), 'report grant').toBe(201);
  const { grant, tickets } = (await granted.json()) as { grant: string; tickets: { screenshot?: string; replay?: string } };
  const uploads: TicketedUploads = { clientSubmissionId, grant };
  if (attachments.screenshot) {
    const shot = await page.request.put(`/api/screenshot?ticket=${encodeURIComponent(tickets.screenshot!)}`, {
      headers: { 'x-api-key': token, 'content-type': 'image/png', ...visitor },
      data: attachments.screenshot
    });
    expect(shot.status(), 'screenshot upload').toBe(200);
    uploads.screenshotRef = ((await shot.json()) as { key: string }).key;
  }
  if (attachments.replay !== undefined) {
    const replay = await page.request.put(`/api/replay?ticket=${encodeURIComponent(tickets.replay!)}`, {
      headers: { 'x-api-key': token, ...visitor },
      data: attachments.replay
    });
    expect(replay.status(), 'replay upload').toBe(200);
    uploads.replayRef = ((await replay.json()) as { key: string }).key;
  }
  return uploads;
}
