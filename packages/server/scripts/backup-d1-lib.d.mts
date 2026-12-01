export interface MigrateStep {
  name: string;
  command: string[];
}

export interface StepsResult {
  status: number;
  failed: string | null;
  completed: string[];
}

export interface BackupLogEntry {
  bookmark: string;
  object: string;
  gitSha: string;
  time: string;
}

export interface ExportSummary {
  tables: number;
  rows: number;
  indexes: number;
}

export const BACKUP_BUCKET: string;
export function parseBookmark(output: string): string;
export function timeTravelInfoCommand(): string[];
export function backupArtifactName(date: Date, bookmark: string): string;
export function assertExportPath(path: string, repoRoot: string): void;
export function exportCommand(outputPath: string, repoRoot: string): string[];
export function uploadCommand(name: string, filePath: string): string[];
export function verifyCommand(name: string): string[];
export function migrateRemoteSteps(): MigrateStep[];
export function runSteps(steps: MigrateStep[], run: (step: MigrateStep) => number): StepsResult;
export function redactExportOutput(output: string): string;
export function wranglerEnv(env: Record<string, string | undefined>): Record<string, string | undefined>;
export function backupLogEntry(entry: BackupLogEntry): string;
export function orderExportForImport(sqlText: string): string;
export function summarizeExport(sqlText: string): ExportSummary;
