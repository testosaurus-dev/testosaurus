export interface ScriptChunk {
  name: string;
  entry: string;
  file: string;
  loader: string;
}

export const SCRIPT_CHUNKS: ScriptChunk[];
export function isScriptChunkFile(name: string): boolean;
export function listScriptChunkFiles(directory: string): Promise<string[]>;
