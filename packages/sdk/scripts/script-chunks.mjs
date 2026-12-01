import { readdir } from 'node:fs/promises';

export const SCRIPT_CHUNKS = [
  { name: 'html2canvas', entry: 'src/chunks/html2canvas.ts', file: 'testosaurus-screenshot.js', loader: 'loadHtml2canvas' },
  { name: 'rrweb', entry: 'src/chunks/rrweb.ts', file: 'testosaurus-replay.js', loader: 'loadRecord' }
];

const SCRIPT_CHUNK_FILE = /^testosaurus-[a-z0-9]+(?:-[a-z0-9]+)*\.js$/;

export function isScriptChunkFile(name) {
  return SCRIPT_CHUNK_FILE.test(name);
}

export async function listScriptChunkFiles(directory) {
  return (await readdir(directory)).filter(isScriptChunkFile).sort();
}
