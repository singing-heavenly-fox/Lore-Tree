// Optional backup-health bookkeeping. Small, synchronous, and safe to lose.
export const BACKUP_PREFS_KEY = "loretree-backup-prefs";

export interface BackupPrefs {
  /** Epoch ms of the last exported/copied backup. */
  lastBackupAt?: number;
  /** Epoch ms when the nudge was dismissed. */
  dismissedAt?: number;
}

export const BACKUP_NUDGE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

function readTimestamp(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined;
}

export function loadBackupPrefs(): BackupPrefs {
  try {
    const raw = localStorage.getItem(BACKUP_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const lastBackupAt = readTimestamp(record, "lastBackupAt");
    const dismissedAt = readTimestamp(record, "dismissedAt");
    return {
      ...(lastBackupAt !== undefined ? { lastBackupAt } : {}),
      ...(dismissedAt !== undefined ? { dismissedAt } : {}),
    };
  } catch {
    return {};
  }
}

export function saveBackupPrefs(prefs: BackupPrefs): void {
  try {
    localStorage.setItem(BACKUP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are optional; never block the app on quota failures.
  }
}

export function markBackupMade(now = Date.now()): BackupPrefs {
  const next = { ...loadBackupPrefs(), lastBackupAt: now };
  saveBackupPrefs(next);
  return next;
}

export function dismissBackupNudge(now = Date.now()): BackupPrefs {
  const next = { ...loadBackupPrefs(), dismissedAt: now };
  saveBackupPrefs(next);
  return next;
}

/**
 * Recommend a backup only when there is real work to lose, it has been at
 * least a week (or none was ever made), and the nudge was not dismissed after
 * the last backup.
 */
export function shouldRecommendBackup(
  prefs: BackupPrefs,
  hasActivity: boolean,
  now = Date.now()
): boolean {
  if (!hasActivity) return false;
  const stale =
    !prefs.lastBackupAt ||
    now - prefs.lastBackupAt >= BACKUP_NUDGE_INTERVAL_MS;
  if (!stale) return false;
  const dismissed =
    prefs.dismissedAt !== undefined &&
    prefs.dismissedAt >= (prefs.lastBackupAt ?? 0);
  return !dismissed;
}
