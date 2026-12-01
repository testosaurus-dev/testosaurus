import { describe, expect, it } from 'vitest';
import { installSnippet } from './install-snippet';

const ENDPOINT = 'https://testosaurus.dev';
const SCRIPT_URL = 'https://testosaurus.dev/testosaurus.js?v=0e2e4b4a5f9f';
const APP_TOKEN = 'pk_0123456789abcdef0123456789abcdef0123456789abcdef';

describe('installSnippet', () => {
  it('writes the queue stub, the deferred versioned script and the init call, in that order', () => {
    expect(installSnippet(ENDPOINT, SCRIPT_URL, APP_TOKEN)).toBe(
      '<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>\n' +
        `<script defer src="${SCRIPT_URL}"></script>\n` +
        `<script>Testosaurus.init({\n  "endpoint": "${ENDPOINT}",\n  "apiKey": "${APP_TOKEN}"\n});</script>`
    );
  });

  it('is identical to what the dashboard install step showed before the helper moved here', () => {
    const endpoint = 'http://127.0.0.1:8787';
    const sdkUrl = new URL('/testosaurus.js?v=abc123', endpoint).href;
    const values = JSON.stringify({ endpoint, apiKey: 'pk_demo' }, null, 2);
    const previous = `<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>\n<script defer src="${sdkUrl}"></script>\n<script>Testosaurus.init(${values});</script>`;
    expect(installSnippet(endpoint, sdkUrl, 'pk_demo')).toBe(previous);
  });

  it('keeps the queue stub before the deferred script and the init call last', () => {
    const snippet = installSnippet(ENDPOINT, SCRIPT_URL, APP_TOKEN);
    expect(snippet.indexOf('{ q: [] }')).toBeLessThan(snippet.indexOf('<script defer'));
    expect(snippet.indexOf('<script defer')).toBeLessThan(snippet.indexOf('Testosaurus.init({'));
    expect(snippet.split('\n').filter((line) => line.startsWith('<script'))).toHaveLength(3);
  });
});
