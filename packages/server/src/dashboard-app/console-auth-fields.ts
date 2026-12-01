import { consoleFailureText } from './console-form';
import { ApiError } from './http';
import { fieldSummary } from './ui';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const NAME_REQUIRED = 'Enter your name. Teammates you invite will see it.';
export const EMAIL_REQUIRED = 'Enter your email address.';
export const EMAIL_INVALID = 'Enter a valid email address, like you@example.com.';
export const PASSWORD_REQUIRED = 'Enter your password.';
export const PASSWORD_SHORT = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
export const PASSWORD_LONG = `Use at most ${MAX_PASSWORD_LENGTH} characters.`;
export const PASSWORD_HINT = `at least ${MIN_PASSWORD_LENGTH} characters`;
export const SIGN_IN_FAILED = 'Email or password is incorrect.';
const SIGN_IN_LIMITED = 'Too many attempts. Try again in a minute.';
const SERVER_TROUBLE = 'Something went wrong on our side. Try again in a minute.';
const SIGN_UP_TROUBLE = "Couldn't create the account. Check your connection and try again.";
export const UNVERIFIED = 'Confirm your email first. Use the newest link in your inbox, or send a new one.';
export const ALREADY_REGISTERED = 'If you already have an account, sign in or reset your password.';
export const ACCESS_CODE_FROM_LINK = 'From your link.';
export const ACCESS_CODE_HINT = 'Beta invitations come as a link. If you have one, open it instead.';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BODY_FIELD = /^\[body\.([\w.]+)\]\s*/;
const BARE_STATUS = /^http \d+$/;
const SERVER_ERROR_STATUS = 500;
const TOO_MANY_REQUESTS = 429;
const FORBIDDEN = 403;

type SignUpField = 'name' | 'email' | 'password';

function validEmail(value: string): boolean {
  return EMAIL_SHAPE.test(value.trim());
}

export function signInEmailIssue(value: string): string | null {
  const email = value.trim();
  if (email === '') return EMAIL_REQUIRED;
  return validEmail(email) ? null : EMAIL_INVALID;
}

export function signInPasswordIssue(value: string): string | null {
  return value === '' ? PASSWORD_REQUIRED : null;
}

export function nameIssue(value: string): string | null {
  return value.trim() === '' ? NAME_REQUIRED : null;
}

export function signUpEmailIssue(value: string): string | null {
  return validEmail(value) ? null : EMAIL_INVALID;
}

export function newPasswordIssue(value: string): string | null {
  if (value.length < MIN_PASSWORD_LENGTH) return PASSWORD_SHORT;
  return value.length > MAX_PASSWORD_LENGTH ? PASSWORD_LONG : null;
}

export function isUnverified(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === FORBIDDEN && error.code === 'EMAIL_NOT_VERIFIED';
}

export function signInFailureText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status >= SERVER_ERROR_STATUS) return SERVER_TROUBLE;
    if (error.status === TOO_MANY_REQUESTS) return SIGN_IN_LIMITED;
    if (error.code === 'INVALID_EMAIL_OR_PASSWORD' || error.status === 400 || error.status === 401) return SIGN_IN_FAILED;
    return BARE_STATUS.test(error.message) ? SERVER_TROUBLE : consoleFailureText(error);
  }
  return consoleFailureText(error);
}

function signUpIssue(error: unknown): { field: SignUpField; message: string } | null {
  if (!(error instanceof ApiError) || error.status >= SERVER_ERROR_STATUS) return null;
  if (error.code === 'PASSWORD_TOO_SHORT') return { field: 'password', message: PASSWORD_SHORT };
  if (error.code === 'PASSWORD_TOO_LONG') return { field: 'password', message: PASSWORD_LONG };
  const field = BODY_FIELD.exec(error.message)?.[1];
  if (field === 'email') return { field: 'email', message: EMAIL_INVALID };
  if (field === 'name') return { field: 'name', message: NAME_REQUIRED };
  if (field === 'password') return { field: 'password', message: PASSWORD_SHORT };
  return null;
}

export function signUpFieldErrors(error: unknown): Record<string, string> | null {
  const issue = signUpIssue(error);
  return issue ? { [issue.field]: issue.message } : null;
}

export function signUpFailureText(error: unknown): string {
  const issue = signUpIssue(error);
  if (issue) return fieldSummary([issue.field]);
  if (error instanceof ApiError) {
    if (error.status >= SERVER_ERROR_STATUS) return SIGN_UP_TROUBLE;
    if (error.code === 'USER_ALREADY_EXISTS' || error.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') return ALREADY_REGISTERED;
    return BARE_STATUS.test(error.message) ? SIGN_UP_TROUBLE : consoleFailureText(error);
  }
  return error instanceof TypeError ? SIGN_UP_TROUBLE : consoleFailureText(error);
}
