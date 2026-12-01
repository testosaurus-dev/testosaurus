declare module 'node:child_process' {
  export interface ExecFileError extends Error {
    code?: number | string;
  }
  export interface ExecFileOptions {
    cwd?: string;
    env?: Record<string, string | undefined>;
  }
  export type ExecFileCallback = (error: ExecFileError | null, stdout: string, stderr: string) => void;
  export function execFile(file: string, args: string[], callback: ExecFileCallback): void;
  export function execFile(file: string, args: string[], options: ExecFileOptions, callback: ExecFileCallback): void;
}

declare module 'node:http' {
  export type IncomingHttpHeaders = Record<string, string | string[] | undefined>;
  export interface IncomingMessage {
    url?: string;
    headers: IncomingHttpHeaders;
  }
  export interface ServerResponse {
    writeHead(status: number, headers: Record<string, string>): void;
    end(body: string): void;
  }
  export interface Server {
    listen(port: number, host: string, callback: () => void): void;
    address(): import('node:net').AddressInfo | string | null;
    close(callback: () => void): void;
  }
  export function createServer(handler: (req: IncomingMessage, res: ServerResponse) => void): Server;
}

declare module 'node:net' {
  export interface AddressInfo {
    address: string;
    family: string;
    port: number;
  }
}

declare module 'node:fs/promises' {
  export interface Dirent {
    name: string;
    isDirectory(): boolean;
    isFile(): boolean;
  }
  export function readdir(path: string): Promise<string[]>;
  export function readdir(path: string, options: { withFileTypes: true }): Promise<Dirent[]>;
  export function readFile(path: string): Promise<Uint8Array>;
}

declare module 'node:path' {
  export function dirname(path: string): string;
}

declare module 'node:process' {
  export const execPath: string;
}
