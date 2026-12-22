// Private GitHub Gist workspace sync.
//
// Credentials live only in `loretree-sync-config`, which is a local-only key:
// it is never part of a `.loretree.json` export and never uploaded inside the
// Gist payload (the payload is exactly the v1 backup envelope).
import {
  parseBackup,
  type LoreTreeBackup,
  type PersistedWorkspace,
} from "./storage";

export const SYNC_CONFIG_KEY = "loretree-sync-config";
export const PRE_SYNC_SNAPSHOT_KEY = "loretree-pre-sync-snapshot";
const WORKSPACE_MIRROR_KEY = "loretree-workspace-mirrored-at";
const GIST_API = "https://api.github.com/gists";
const GIST_FILENAME = "loretree workspace.json";
const GIST_DESCRIPTION = "LoreTree workspace backup";

export interface SyncConfig {
  githubToken?: string;
  gistId?: string;
  lastSyncedAt?: number;
}

function timestamp(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function loadSyncConfig(): SyncConfig {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const githubToken = text(record.githubToken);
    const gistId = text(record.gistId);
    const lastSyncedAt = timestamp(record.lastSyncedAt);
    return {
      ...(githubToken ? { githubToken } : {}),
      ...(gistId ? { gistId } : {}),
      ...(lastSyncedAt !== undefined ? { lastSyncedAt } : {}),
    };
  } catch {
    return {};
  }
}

export function saveSyncConfig(config: SyncConfig): void {
  try {
    localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Sync settings are optional; never block the app on storage failures.
  }
}

function githubHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body?.message === "string" && body.message) return body.message;
  } catch {
    // Fall through to the status line.
  }
  return `${response.status} ${response.statusText}`.trim();
}

export async function pushWorkspaceToGist(options: {
  token: string;
  gistId?: string;
  backup: LoreTreeBackup;
}): Promise<{ gistId: string }> {
  const token = options.token.trim();
  if (!token) throw new Error("A GitHub token is required.");
  const gistId = options.gistId?.trim();
  const files = {
    [GIST_FILENAME]: { content: JSON.stringify(options.backup, null, 2) },
  };

  const response = await fetch(gistId ? `${GIST_API}/${gistId}` : GIST_API, {
    method: gistId ? "PATCH" : "POST",
    headers: githubHeaders(token),
    body: JSON.stringify(
      gistId
        ? { description: GIST_DESCRIPTION, files }
        : { description: GIST_DESCRIPTION, public: false, files }
    ),
  });
  if (!response.ok) {
    throw new Error(`GitHub push failed: ${await readError(response)}`);
  }
  const json = (await response.json()) as { id?: unknown };
  if (typeof json.id !== "string" || !json.id) {
    throw new Error("GitHub did not return a Gist ID.");
  }
  return { gistId: json.id };
}

export interface PulledGistBackup {
  backup: LoreTreeBackup;
  exportedAt: string;
}

function findBackupFile(
  files: Record<string, unknown>
): Record<string, unknown> | null {
  const preferred = files[GIST_FILENAME];
  if (preferred && typeof preferred === "object" && !Array.isArray(preferred)) {
    return preferred as Record<string, unknown>;
  }
  for (const value of Object.values(files)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof (value as Record<string, unknown>).content === "string"
    ) {
      return value as Record<string, unknown>;
    }
  }
  return null;
}

export async function pullWorkspaceFromGist(
  token: string,
  gistId: string
): Promise<PulledGistBackup> {
  const trimmedToken = token.trim();
  const trimmedGistId = gistId.trim();
  if (!trimmedToken) throw new Error("A GitHub token is required.");
  if (!trimmedGistId) throw new Error("A Gist ID is required.");

  const response = await fetch(`${GIST_API}/${trimmedGistId}`, {
    headers: githubHeaders(trimmedToken),
  });
  if (!response.ok) {
    throw new Error(`GitHub pull failed: ${await readError(response)}`);
  }

  const json = (await response.json()) as unknown;
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("Unexpected response from GitHub.");
  }
  const files = (json as Record<string, unknown>).files;
  if (!files || typeof files !== "object" || Array.isArray(files)) {
    throw new Error("This Gist has no files.");
  }

  const file = findBackupFile(files as Record<string, unknown>);
  if (!file) {
    throw new Error("This Gist does not contain a LoreTree backup file.");
  }
  if (file.truncated === true) {
    throw new Error("This Gist file is too large to read through the API.");
  }
  if (typeof file.content !== "string") {
    throw new Error("This Gist file has no readable content.");
  }

  const backup = parseBackup(file.content);
  if (!backup) {
    throw new Error("This Gist does not contain a valid LoreTree backup.");
  }
  return { backup, exportedAt: backup.exportedAt };
}

/** Epoch ms of the last synchronous workspace mirror write, or 0. */
export function readLocalWorkspaceModifiedAt(): number {
  try {
    const raw = localStorage.getItem(WORKSPACE_MIRROR_KEY);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function isRemoteOlderThanLocal(
  remoteExportedAt: string,
  localModifiedAt: number
): boolean {
  if (!localModifiedAt) return false;
  const remote = Date.parse(remoteExportedAt);
  return Number.isFinite(remote) && remote < localModifiedAt;
}

/** Rollback point captured immediately before a pull overwrites local state. */
export function savePreSyncSnapshot(workspace: PersistedWorkspace): void {
  try {
    localStorage.setItem(
      PRE_SYNC_SNAPSHOT_KEY,
      JSON.stringify({ savedAt: Date.now(), workspace })
    );
  } catch {
    // A snapshot is best effort; the pull itself must not crash on quota.
  }
}
