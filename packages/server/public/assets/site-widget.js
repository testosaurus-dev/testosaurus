fetch('/api/site-feedback-key', { credentials: 'omit' })
  .then((response) => (response.status === 200 ? response.json() : null))
  .then((body) => {
    if (body && typeof body.apiKey === 'string' && body.apiKey) {
      window.Testosaurus.init({ endpoint: location.origin, apiKey: body.apiKey, showWelcome: false });
    }
  })
  .catch(() => {});
