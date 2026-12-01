const REGISTRY_KEY = Symbol.for('testosaurus.chunks');

type ChunkRegistry = Record<string, unknown>;
type RegistryScope = typeof globalThis & { [REGISTRY_KEY]?: ChunkRegistry };

function registry(): ChunkRegistry {
  const scope = globalThis as RegistryScope;
  scope[REGISTRY_KEY] ??= {};
  return scope[REGISTRY_KEY];
}

export function registerChunk(name: string, value: unknown): void {
  registry()[name] = value;
}

export function getChunk<T>(name: string): T | undefined {
  return registry()[name] as T | undefined;
}
