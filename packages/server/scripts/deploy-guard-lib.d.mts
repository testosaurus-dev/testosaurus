export interface GuardViolation {
  problem: string;
  remedy: string;
}

export interface MigrationFile {
  name: string;
  sha256: string;
}

export type MigrationLock = Record<string, string>;

export interface MigratePreflightInput {
  status: string | null;
  head: string | null;
  originHead: string | null;
  files: MigrationFile[];
  lock: MigrationLock;
}

export interface DeployGuardInput extends MigratePreflightInput {
  remoteList: string | null;
  secretList: string | null;
  wranglerToml: string;
}

export function migrationHash(sql: string): string;
export function migrationLockViolations(files: MigrationFile[], lock: MigrationLock, options?: { requireAllLocked?: boolean }): GuardViolation[];
export function lockAppliedMigrations(files: MigrationFile[], lock: MigrationLock, pending: string[]): MigrationLock;
export function pendingRemoteMigrations(output: string): string[] | null;
export function remoteMigrationViolations(output: string | null): GuardViolation[];
export function requiredSecretViolations(output: string | null, tomlText: string): GuardViolation[];
export function operatorSecretViolations(secretOutput: string | null, tomlText: string): GuardViolation[];
export function smokeEnvViolations(tomlText: string): GuardViolation[];
export function cronViolations(tomlText: string): GuardViolation[];
export function appBaseUrlViolations(tomlText: string): GuardViolation[];
export function wranglerConfigViolations(tomlText: string): GuardViolation[];
export function gitStateViolations(status: string | null, head: string | null, originHead: string | null): GuardViolation[];
export function migratePreflightViolations(input: MigratePreflightInput): GuardViolation[];
export function deployViolations(input: DeployGuardInput): GuardViolation[];
export function formatViolations(violations: GuardViolation[]): string;
