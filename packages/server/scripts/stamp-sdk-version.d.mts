export const VERSION_MARKER: string;
export function replaceVersionRefs(html: string, hash: string): string;
export function collectFiles(root: string, extensions?: string[]): Promise<string[]>;
export function stampHash(files: string[], hash: string): Promise<void>;
