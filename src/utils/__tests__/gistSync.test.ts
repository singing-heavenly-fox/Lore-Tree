import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseBackup, type LoreTreeBackup } from "../storage";
import {
  PRE_SYNC_SNAPSHOT_KEY,
  SYNC_CONFIG_KEY,
  isRemoteOlderThanLocal,
  loadSyncConfig,
  pullWorkspaceFromGist,
  pushWorkspaceToGist,
  readLocalWorkspaceModifiedAt,
  savePreSyncSnapshot,
  saveSyncConfig,
} from "../gistSync";

const minimalTree = {
  id: "tree-1",
  title: "Test Tree",
  nodes: [{ id: "a", title: "Root" }],
};

function backup(): LoreTreeBackup {
  const parsed = parseBackup(
    JSON.stringify({ library: { trees: [minimalTree] } })
  );
  if (!parsed) throw new Error("fixture backup did not parse");
  return parsed;
}

function response(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    statusText: ok ? "OK" : "Not Found",
    json: async () => body,
  };
}

describe("gist sync", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stores credentials in the dedicated local-only key", () => {
    saveSyncConfig({
      githubToken: "ghp_secret",
      gistId: "gist-1",
      lastSyncedAt: 123,
    });
    expect(localStorage.getItem(SYNC_CONFIG_KEY)).toContain("ghp_secret");
    expect(loadSyncConfig()).toEqual({
      githubToken: "ghp_secret",
      gistId: "gist-1",
      lastSyncedAt: 123,
    });
  });

  it("creates a private Gist without ever uploading the token", async () => {
    const fetchMock = vi.fn(async () => response({ id: "gist-123" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await pushWorkspaceToGist({
      token: "ghp_secret",
      backup: backup(),
    });
    expect(result.gistId).toBe("gist-123");

    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = String(call[1].body);
    expect(call[0]).toBe("https://api.github.com/gists");
    expect(call[1].method).toBe("POST");
    expect(body).not.toContain("ghp_secret");
    const parsed = JSON.parse(body) as {
      public?: boolean;
      files: Record<string, { content: string }>;
    };
    expect(parsed.public).toBe(false);
    expect(parsed.files["loretree workspace.json"]?.content).toBeTruthy();
  });

  it("patches the saved Gist on later pushes", async () => {
    const fetchMock = vi.fn(async () => response({ id: "gist-123" }));
    vi.stubGlobal("fetch", fetchMock);

    await pushWorkspaceToGist({
      token: "ghp_secret",
      gistId: "gist-123",
      backup: backup(),
    });
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe("https://api.github.com/gists/gist-123");
    expect(call[1].method).toBe("PATCH");
  });

  it("pulls and validates a workspace backup", async () => {
    const envelope = JSON.stringify(backup());
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response({
          files: { "loretree workspace.json": { content: envelope } },
        })
      )
    );
    const pulled = await pullWorkspaceFromGist("ghp_secret", "gist-1");
    expect(pulled.backup.library.trees[0]?.id).toBe("tree-1");
    expect(pulled.exportedAt).toBe(pulled.backup.exportedAt);
  });

  it("rejects a Gist that is not a valid backup", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response({
          files: { "loretree workspace.json": { content: "not json" } },
        })
      )
    );
    await expect(pullWorkspaceFromGist("ghp_secret", "gist-1")).rejects.toThrow(
      /valid LoreTree backup/
    );
  });

  it("compares remote export time against the local mirror", () => {
    expect(isRemoteOlderThanLocal("2026-01-01T00:00:00.000Z", 0)).toBe(false);
    expect(
      isRemoteOlderThanLocal(
        "2026-01-01T00:00:00.000Z",
        Date.parse("2026-02-01T00:00:00.000Z")
      )
    ).toBe(true);
    expect(
      isRemoteOlderThanLocal(
        "2026-03-01T00:00:00.000Z",
        Date.parse("2026-02-01T00:00:00.000Z")
      )
    ).toBe(false);
    expect(isRemoteOlderThanLocal("not-a-date", 123)).toBe(false);
  });

  it("reads the workspace mirror timestamp", () => {
    localStorage.setItem("loretree-workspace-mirrored-at", "1700000000000");
    expect(readLocalWorkspaceModifiedAt()).toBe(1700000000000);
  });

  it("writes a rollback snapshot before a pull", () => {
    savePreSyncSnapshot({
      library: { trees: [], activeTreeId: null },
      progressByTree: {},
      resourceUrls: {},
      profile: backup().profile,
    });
    const raw = localStorage.getItem(PRE_SYNC_SNAPSHOT_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw as string).savedAt).toBeTypeOf("number");
  });
});
