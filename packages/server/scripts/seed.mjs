import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const config = join(root, 'packages/server/wrangler.toml');

execSync(`npx wrangler d1 migrations apply DB --config "${config}" --env smoke --local`, { stdio: 'inherit' });
execSync(`npx wrangler d1 execute DB --config "${config}" --env smoke --local --command "DELETE FROM rateLimit"`, { stdio: 'inherit' });
execSync(`npx wrangler d1 execute DB --config "${config}" --env smoke --local --command "DELETE FROM allowed_origins"`, { stdio: 'inherit' });
execSync(`npx wrangler d1 execute DB --config "${config}" --env smoke --local --command "DELETE FROM email_sends"`, { stdio: 'inherit' });
execSync(`npx wrangler d1 execute DB --config "${config}" --env smoke --local --command "DELETE FROM email_request_marks"`, { stdio: 'inherit' });
execSync(`npx wrangler d1 execute DB --config "${config}" --env smoke --local --file "${join(here, 'seed.sql')}"`, { stdio: 'inherit' });
execSync(`node "${join(here, 'seed-user.mjs')}"`, { stdio: 'inherit' });
console.log('seeded local D1');
