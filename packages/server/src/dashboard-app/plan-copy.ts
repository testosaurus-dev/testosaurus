import { supportAddress } from './site-address';

export const FREE_PLAN_LINE = 'Free · 1 app · you + 1 teammate · 100 reports a month, all AI-sorted · 90-day retention';
export const PRO_PLAN_LINE = 'Pro · EUR 9 a month, VAT included · 10 apps · unlimited teammates · 1,000 AI-sorted reports a month · 365-day retention';
export const UPGRADE_LABEL = 'Upgrade to Pro: EUR 9 a month, VAT included';
export const FREE_FULL_NOTE = 'Free stops accepting reports at 100 a month. Upgrade to Pro to keep them coming.';
export const PRO_AI_FULL_NOTE = 'New reports are stored and sorted from the 1st of next month.';
export const FREE_SEAT_NOTE = 'Free includes you + 1 teammate. Upgrade to Pro for unlimited teammates.';
export function managedRunNote(): string {
  return `Managed runs use AI credit granted by the Testosaurus team. Write to ${supportAddress()}.`;
}
