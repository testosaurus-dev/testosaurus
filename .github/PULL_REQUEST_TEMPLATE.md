## What and why

Describe the change and the problem it solves. Link the issue (for example `Closes #123`). Larger changes need an agreed issue first, see CONTRIBUTING.md.

## Tests

- Pointed tests I ran:
- Full gate (`npm run build && npm test && npm run typecheck`):
- Smoke tests, if the UI or account flows changed:

## CLA

CLA Assistant asks you to sign the contributor licence agreement (CLA.md) on your first pull request. It cannot be merged until you sign.

## Checklist

- [ ] A test failed first and passes now.
- [ ] Typecheck passes.
- [ ] No code comments were added.
- [ ] No generated files are in the diff, in particular nothing under `packages/server/public`.
- [ ] Applied migrations are untouched, and a new migration is numbered above the lock.
- [ ] Docs changed where behaviour changed.
- [ ] No secrets, tokens or personal data are in the diff.
