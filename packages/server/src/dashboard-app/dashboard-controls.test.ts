// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => ''
  } as unknown as Response;
}

describe('owner-only API errors', () => {
  it('turns the server refusal into the plain owner-only message with a stable code', async () => {
    const http = await import('./http');
    const error = await http.readApiError(jsonResponse({ error: 'owner role required' }, 403));
    expect(error).toBeInstanceOf(http.ApiError);
    expect(error.status).toBe(403);
    expect(error.code).toBe('owner_only');
    expect(error.message).toBe('Only the workspace owner can change this.');
  });

  it('keeps every other refusal as the server wrote it', async () => {
    const http = await import('./http');
    const upgrade = await http.readApiError(jsonResponse({ error: 'Full widget customization requires Pro', code: 'upgrade_required' }, 403));
    expect(upgrade.message).toBe('Full widget customization requires Pro');
    expect(upgrade.code).toBe('upgrade_required');
    expect(upgrade).toBeInstanceOf(http.ApiError);
    expect(upgrade.status).toBe(403);
    expect(upgrade.code).not.toBe('owner_only');
    const missing = await http.readApiError(jsonResponse({ error: 'owner role required' }, 404));
    expect(missing).toBeInstanceOf(http.ApiError);
    expect(missing.status).toBe(404);
    expect(missing.code).not.toBe('owner_only');
    expect(new Error('owner role required')).not.toBeInstanceOf(http.ApiError);
  });

  it('shows the plain message wherever a call fails for a member', async () => {
    globalThis.fetch = (async () => jsonResponse({ error: 'owner role required' }, 403)) as typeof fetch;
    const api = await import('./api');
    await expect(api.archiveProject('p1', true)).rejects.toMatchObject({ message: 'Only the workspace owner can change this.', status: 403 });
  });
});
