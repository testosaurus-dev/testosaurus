import { RESOURCES_BY_ID } from '../monetization';
import { planFor } from '../plans';
import type { FactCell } from './console-canvas';
import { formatEuros } from './dom';

const FREE_PLAN_PRICE_MICROS = 0;

export interface FreePlanFigures {
  apps: number;
  reports: number;
}

function freePlanFigures(): FreePlanFigures {
  return { apps: planFor('free').projectLimit, reports: RESOURCES_BY_ID.submissions.included.free };
}

function count(value: number): string {
  return value.toLocaleString('en-US');
}

export function freePromise(figures: FreePlanFigures = freePlanFigures()): string {
  const apps = figures.apps === 1 ? 'One app' : `${count(figures.apps)} apps`;
  return `${apps}, you + 1 teammate, ${count(figures.reports)} reports a month, all AI-sorted, no card.`;
}

export function proPromise(): string {
  return 'Pro is EUR 9 a month, VAT included: 10 apps, unlimited teammates, 1,000 AI-sorted reports a month.';
}

export function freeFacts(figures: FreePlanFigures = freePlanFigures()): FactCell[] {
  return [
    { numeral: count(figures.apps), label: figures.apps === 1 ? 'app' : 'apps' },
    { numeral: count(figures.reports), label: 'reports a month' },
    { numeral: formatEuros(FREE_PLAN_PRICE_MICROS), label: 'no card' }
  ];
}
