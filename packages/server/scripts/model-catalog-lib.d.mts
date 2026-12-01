export interface GatewayModel {
  id?: string;
  name?: string;
  owned_by?: string;
  type?: string;
  tags?: string[];
  modalities?: { input?: string[]; output?: string[] };
  pricing?: { input?: string; output?: string };
}

export interface CatalogEntry {
  id: string;
  label: string;
  owner: string;
  inMicrosPerTok: number;
  outMicrosPerTok: number;
  vision: boolean;
  structuredOutput: boolean;
  free: boolean;
}

export interface TokenPrices {
  inMicrosPerTok: number;
  outMicrosPerTok: number;
}

export interface PriceChange {
  id: string;
  before: TokenPrices;
  after: TokenPrices;
}

export function selectCatalogEntries(models: GatewayModel[], options?: { eurRate?: number }): CatalogEntry[];
export function missingRequiredModels(entries: CatalogEntry[], requiredIds: string[]): string[];
export function priceChanges(before: CatalogEntry[], after: CatalogEntry[], ids: string[]): PriceChange[];
export function parseModelIdList(text: string): string[];
