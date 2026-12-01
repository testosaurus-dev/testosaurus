interface TrustedPolicy {
  createHTML(input: string): unknown;
  createScriptURL(input: string): unknown;
}

interface TrustedTypesFactory {
  createPolicy(name: string, rules: { createHTML: (input: string) => string; createScriptURL: (input: string) => string }): TrustedPolicy;
}

let policy: TrustedPolicy | null | undefined;

function trustedPolicy(): TrustedPolicy | null {
  if (policy !== undefined) return policy;
  policy = null;
  try {
    const factory = (globalThis as { trustedTypes?: TrustedTypesFactory }).trustedTypes;
    if (factory) policy = factory.createPolicy('testosaurus', { createHTML: (input) => input, createScriptURL: (input) => input });
  } catch {
    policy = null;
  }
  return policy;
}

export function toTrustedHTML(html: string): string {
  const active = trustedPolicy();
  return active ? (active.createHTML(html) as string) : html;
}

export function toTrustedScriptURL(url: string): string {
  const active = trustedPolicy();
  return active ? (active.createScriptURL(url) as string) : url;
}
