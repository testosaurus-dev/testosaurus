// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

interface NodeUrl {
  URL: typeof URL;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const { URL: NodeURL } = await vi.importActual<NodeUrl>('node:url');

const API_EXPORTS_AT_WAVE_START = [
  'acceptInvite', 'addOrigin', 'apiFetch', 'archiveProject', 'AuthError', 'BALANCE_ALERT_THRESHOLD_PCT', 'createProject',
  'createToken', 'deleteAccount', 'deleteLinearIntegration', 'deleteProject', 'deleteStorageObject', 'deleteSubmission', 'deleteToken',
  'exportProjectData', 'exportSubmissions', 'fetchBillingState', 'fetchCodingWorkflow', 'fetchInsights', 'fetchIntegrations',
  'fetchInvitePreview', 'fetchIssue', 'fetchIssues', 'fetchLinearTeams', 'fetchManagementKeys', 'fetchMembers', 'fetchModels',
  'fetchOrigins', 'fetchProjectGithub', 'fetchProjectLinear', 'fetchProjects', 'fetchReplay', 'fetchStorage',
  'fetchStorageTop', 'fetchSubmission', 'fetchSubmissions', 'fetchUsage', 'forgotPassword', 'getSdkVersion', 'getSession',
  'installCodingWorkflow', 'InviteBlockedError', 'inviteMember', 'listTokens', 'mergeIssue', 'mintBootstrapToken', 'mintManagementKey',
  'openPortal', 'purgeProjectSubmissions', 'raiseSubmission', 'reconcileIssueLink', 'reDistill', 'removeGithubIntegration',
  'removeOrigin', 'removeProjectGithub', 'removeProjectLinear', 'removeWorkspaceMember', 'renameProject', 'renameToken', 'resetPassword',
  'retryProvisionTurnstile', 'revokeManagementKey', 'saveProjectGithub', 'saveProjectNotifications', 'screenshotUrl', 'setLinearTeam',
  'setSubmissionStatus', 'setTokenMode', 'signIn', 'signOut', 'signUp', 'splitIssue', 'startCheckout', 'startTopup', 'updateAiSettings',
  'updateBalanceAlerts', 'updateProjectLinear', 'updateProjectTurnstile',
  'updateProjectWidgetTheme', 'updateResourceSettings', 'updateTurnstileMode'
];

const DOMAIN_MODULES = [
  'http', 'auth-api', 'account-api', 'members-api', 'billing-api', 'storage-api', 'submissions-api', 'projects-api',
  'integrations-api', 'keys-api', 'misc-api'
];

const SETTINGS_MODULES = ['settings-shared', 'settings-project-installation', 'settings-connect-agent'];

function source(name: string): string {
  return fs.readFileSync(new NodeURL(`./${name}.ts`, import.meta.url), 'utf8');
}

function relativeImports(name: string): string[] {
  return [...source(name).matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)].map((match) => match[1]);
}

function respond(status: number, body: unknown): void {
  globalThis.fetch = (async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('Unexpected end of JSON input');
      return body;
    }
  }) as unknown as Response) as typeof fetch;
}

describe('dashboard barrels', () => {
  beforeAll(() => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
  });

  it('api.ts still exports every name it exported at the start of the wave', async () => {
    const names = Object.keys(await import('./api'));
    expect(API_EXPORTS_AT_WAVE_START.filter((name) => !names.includes(name))).toEqual([]);
  });

  it('api.ts re-exports every domain module', () => {
    const api = source('api');
    for (const name of DOMAIN_MODULES) expect(api).toContain(`export * from './${name}';`);
  });

  it('account-api.ts is the only home of account deletion', async () => {
    const api = await import('./api');
    const account = await import('./account-api');
    expect(api.deleteAccount).toBe(account.deleteAccount);
    expect(api.AccountDeletionError).toBe(account.AccountDeletionError);
    expect(source('auth-api')).not.toContain('/api/account/delete');
  });
});

describe('import rules', () => {
  it('domain modules import only ./http, never ./api', () => {
    for (const name of DOMAIN_MODULES) {
      const forbidden = relativeImports(name).filter((target) => target !== './http');
      expect({ name, forbidden }).toEqual({ name, forbidden: [] });
    }
  });

  it('settings modules take helpers from ./settings-shared and never from the ./views-settings barrel', () => {
    const siblings = SETTINGS_MODULES.filter((name) => name !== 'settings-shared').map((name) => `./${name}`);
    for (const name of SETTINGS_MODULES) {
      const forbidden = relativeImports(name).filter((target) => target === './views-settings' || siblings.includes(target));
      expect({ name, forbidden }).toEqual({ name, forbidden: [] });
    }
  });
});

describe('ApiError', () => {
  let http: typeof import('./http');
  let api: typeof import('./api');

  beforeAll(async () => {
    http = await import('./http');
    api = await import('./api');
  });

  it('carries status, code and message and is an Error', () => {
    const error = new http.ApiError(409, 'conflict', 'Already exists');
    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(409);
    expect(error.code).toBe('conflict');
    expect(error.message).toBe('Already exists');
    expect(api.ApiError).toBe(http.ApiError);
  });

  it('is thrown by apiFetch with the server error text, code and status', async () => {
    respond(400, { error: 'Name is required', code: 'name_required' });
    const error = await api.apiFetch('/api/projects').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(http.ApiError);
    expect(error).toMatchObject({ status: 400, code: 'name_required', message: 'Name is required' });
  });

  it('prefers error over message and falls back to message for better-auth bodies', async () => {
    respond(422, { error: 'From error', message: 'From message' });
    expect(await api.apiFetch('/x').catch((err: unknown) => err)).toMatchObject({ status: 422, message: 'From error' });
    respond(422, { code: 'PASSWORD_TOO_SHORT', message: 'Password too short' });
    expect(await api.apiFetch('/x').catch((err: unknown) => err)).toMatchObject({ status: 422, code: 'PASSWORD_TOO_SHORT', message: 'Password too short' });
  });

  it('falls back to the status text and a null code when the body has nothing to say', async () => {
    respond(500, undefined);
    expect(await api.apiFetch('/x').catch((err: unknown) => err)).toMatchObject({ status: 500, code: null, message: 'http 500' });
    respond(503, {});
    expect(await api.apiFetch('/x').catch((err: unknown) => err)).toMatchObject({ status: 503, code: null, message: 'http 503' });
  });

  it('keeps 401 as AuthError', async () => {
    respond(401, { error: 'Unauthorized' });
    const error = await api.apiFetch('/x').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(http.AuthError);
    expect(error).not.toBeInstanceOf(http.ApiError);
  });

  it('shows the better-auth text when sign-in and sign-up fail', async () => {
    respond(401, { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' });
    expect(await api.signIn('a@example.com', 'wrong').catch((err: unknown) => err)).toMatchObject({ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' });
    respond(422, { code: 'USER_ALREADY_EXISTS', message: 'User already exists' });
    expect(await api.signUp('a@example.com', 'secret-pass', 'A').catch((err: unknown) => err)).toMatchObject({ status: 422, code: 'USER_ALREADY_EXISTS', message: 'User already exists' });
  });

  it('shows the better-auth text when a password reset fails', async () => {
    respond(400, { code: 'INVALID_TOKEN', message: 'Invalid token' });
    expect(await api.resetPassword('new-secret', 'tok').catch((err: unknown) => err)).toMatchObject({ status: 400, code: 'INVALID_TOKEN', message: 'Invalid token' });
    respond(429, { message: 'Too many requests. Please try again later.' });
    expect(await api.forgotPassword('a@example.com').catch((err: unknown) => err)).toMatchObject({ status: 429, message: 'Too many requests. Please try again later.' });
  });
});
