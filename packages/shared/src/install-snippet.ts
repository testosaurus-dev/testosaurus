export function installSnippet(endpoint: string, scriptUrl: string, apiKey: string): string {
  const values = JSON.stringify({ endpoint, apiKey }, null, 2);
  return `<script>window.Testosaurus = window.Testosaurus || { q: [] }; window.Testosaurus.init = function (o) { this.q.push(o); };</script>\n<script defer src="${scriptUrl}"></script>\n<script>Testosaurus.init(${values});</script>`;
}
