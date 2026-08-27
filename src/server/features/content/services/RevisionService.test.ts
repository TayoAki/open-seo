import { beforeEach, describe, expect, it, vi } from "vitest";
import { RevisionService } from "./RevisionService";
import { RevisionRepository } from "@/server/features/content/repositories/RevisionRepository";
import type { RevisionRow } from "@/server/features/content/repositories/RevisionRepository";

vi.mock("@/server/features/content/repositories/RevisionRepository", () => ({
  RevisionRepository: {
    latest: vi.fn(),
    list: vi.fn(),
    insert: vi.fn(),
    appendPayload: vi.fn(),
    replayWindow: vi.fn(),
  },
}));

const repo = vi.mocked(RevisionRepository);

const revision = (overrides: Partial<RevisionRow> = {}): RevisionRow => ({
  id: "r1",
  articleId: "a1",
  seq: 1,
  kind: "delta",
  payload: "[]",
  author: "user",
  label: null,
  createdAt: new Date().toISOString(),
  ...overrides,
});

const doc = { type: "doc" as const, content: [] };

beforeEach(() => {
  repo.latest.mockResolvedValue(null);
});

describe("recordEdit", () => {
  it("writes a snapshot first, so replay always has a base", async () => {
    await RevisionService.recordEdit({
      articleId: "a1",
      steps: [],
      doc,
      author: "user",
    });

    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ seq: 1, kind: "snapshot" }),
    );
  });

  it("folds a follow-up edit into the open revision", async () => {
    repo.latest.mockResolvedValue(revision({ payload: '[{"a":1}]' }));

    await RevisionService.recordEdit({
      articleId: "a1",
      steps: [{ b: 2 }],
      doc,
      author: "user",
    });

    expect(repo.appendPayload).toHaveBeenCalledWith("r1", '[{"a":1},{"b":2}]');
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("starts a new revision for a different author", async () => {
    repo.latest.mockResolvedValue(revision());

    await RevisionService.recordEdit({
      articleId: "a1",
      steps: [{ b: 2 }],
      doc,
      author: "agent",
    });

    expect(repo.appendPayload).not.toHaveBeenCalled();
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ seq: 2, author: "agent" }),
    );
  });

  it("writes a snapshot every 50th revision", async () => {
    repo.latest.mockResolvedValue(
      revision({ seq: 49, createdAt: "2020-01-01T00:00:00.000Z" }),
    );

    await RevisionService.recordEdit({
      articleId: "a1",
      steps: [{ b: 2 }],
      doc,
      author: "user",
    });

    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ seq: 50, kind: "snapshot" }),
    );
  });

  it("stores a checkpoint as a labelled snapshot, never folded", async () => {
    repo.latest.mockResolvedValue(revision());

    await RevisionService.checkpoint("a1", doc, "agent", "Before draft");

    expect(repo.appendPayload).not.toHaveBeenCalled();
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "snapshot", label: "Before draft" }),
    );
  });
});

describe("documentAt", () => {
  it("rebuilds from the snapshot and its later deltas", async () => {
    repo.replayWindow.mockResolvedValue({
      snapshot: revision({
        seq: 1,
        kind: "snapshot",
        payload: JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Hi" }] },
          ],
        }),
      }),
      deltas: [],
    });

    const result = await RevisionService.documentAt("a1", 1);

    expect(result).toMatchObject({ type: "doc" });
  });

  it("fails loudly when a delta cannot be replayed", async () => {
    repo.replayWindow.mockResolvedValue({
      snapshot: revision({
        seq: 1,
        kind: "snapshot",
        payload: JSON.stringify({ type: "doc", content: [] }),
      }),
      deltas: [{ payload: "not-json", seq: 2 }],
    });

    // A wrong restore is worse than a failed one.
    await expect(RevisionService.documentAt("a1", 2)).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
  });

  it("reports a missing base rather than inventing one", async () => {
    repo.replayWindow.mockResolvedValue(null);

    await expect(RevisionService.documentAt("a1", 5)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
