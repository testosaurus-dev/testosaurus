import type html2canvas from 'html2canvas-pro';
import type { record } from 'rrweb';

export type Html2canvas = typeof html2canvas;
export type RecordEvents = typeof record;

export async function loadHtml2canvas(): Promise<Html2canvas> {
  return (await import('html2canvas-pro')).default;
}

export async function loadRecord(): Promise<RecordEvents> {
  return (await import('rrweb')).record;
}
