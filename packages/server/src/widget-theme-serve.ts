import { resolveWidgetTheme, stripProWidgetThemeFields } from '@testosaurus/shared';
import type { WidgetTheme, WidgetThemePatch } from '@testosaurus/shared';
import { entitlementFor } from './monetization';
import type { PlanId } from './monetization';

export function parseStoredWidgetTheme(json: string | null | undefined): WidgetThemePatch {
  if (!json) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return parsed as WidgetThemePatch;
}

export function widgetThemeForPlan(storedJson: string | null | undefined, plan: PlanId): WidgetTheme {
  const resolved = resolveWidgetTheme(parseStoredWidgetTheme(storedJson));
  return entitlementFor(plan, 'branding.removal').enabled ? resolved : stripProWidgetThemeFields(resolved);
}

export function mergeWidgetThemePatch(storedJson: string | null | undefined, patch: WidgetThemePatch): WidgetThemePatch {
  const stored = parseStoredWidgetTheme(storedJson);
  const merged: Record<string, unknown> = { ...stored, ...patch };
  for (const key of Object.keys(merged)) {
    if (merged[key] === undefined) delete merged[key];
  }
  return merged as WidgetThemePatch;
}
