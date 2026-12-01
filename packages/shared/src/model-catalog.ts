import catalogJson from './model-catalog.generated.json';

export interface ModelCatalogEntry {
  id: string;
  label: string;
  owner: string;
  inMicrosPerTok: number;
  outMicrosPerTok: number;
  vision: boolean;
  structuredOutput: boolean;
  free: boolean;
}

export const DEFAULT_MODEL_ID = 'openai/gpt-4o-mini';

export function modelCatalog(): ModelCatalogEntry[] {
  return catalogJson as ModelCatalogEntry[];
}

export function findModel(id: string): ModelCatalogEntry | null {
  return (catalogJson as ModelCatalogEntry[]).find((entry) => entry.id === id) ?? null;
}
