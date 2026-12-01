export const VERIFICATION_SUBJECT = 'Confirm your email for Testosaurus';
export const EMAIL_CHANGE_CONFIRM_SUBJECT = 'Confirm your new Testosaurus sign-in email';
export const RESET_SUBJECT = 'Reset your Testosaurus password';
export const EXISTING_ACCOUNT_SUBJECT = 'You already have a Testosaurus account';
export const EMAIL_CHANGE_NOTICE_SUBJECT = 'Your Testosaurus sign-in email may change';

export function memberInviteSubjectPattern(ownerLabel: string, ownerAddress: string): RegExp {
  const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escape(ownerLabel)} \\(${escape(ownerAddress)}\\) invited you to .+ on Testosaurus$`);
}

export function agentConnectedSubject(agent: string): string {
  return `${agent} connected to your Testosaurus account`;
}
