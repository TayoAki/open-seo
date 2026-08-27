import { describe, expect, it } from "vitest";
import { Transform } from "@tiptap/pm/transform";
import { markdownToDoc } from "@/shared/content/markdown";
import { contentSchema } from "@/shared/content/schema";
import { docToJson, stepsToJson } from "@/shared/content/serialize";
import {
  applySteps,
  isSnapshotSeq,
  rebuildDoc,
  RevisionReplayError,
  shouldCoalesce,
} from "@/shared/content/revisions";

// Restore correctness is the invariant here: a document rebuilt from a snapshot
// plus its deltas must equal the document the user actually had. Everything
// after a bad delta is unreachable, so replay must fail loudly, never partially.

/** Serialized steps for an edit, exactly as the client records them. */
function stepsFor(markdown: string, edit: (tr: Transform) => void) {
  const tr = new Transform(markdownToDoc(markdown));
  edit(tr);
  return stepsToJson(tr.steps);
}

describe("applySteps", () => {
  it("replays an edit onto the document it was recorded against", () => {
    const doc = markdownToDoc("Hello");
    const steps = stepsFor("Hello", (tr) =>
      tr.insert(6, contentSchema.text(" world")),
    );

    expect(applySteps(doc, steps).textContent).toBe("Hello world");
  });

  it("replays several edits in order", () => {
    const doc = markdownToDoc("b");
    const steps = stepsFor("b", (tr) => {
      tr.insert(1, contentSchema.text("a"));
      tr.insert(3, contentSchema.text("c"));
    });

    expect(applySteps(doc, steps).textContent).toBe("abc");
  });

  it("throws on an unparseable step rather than skipping it", () => {
    expect(() =>
      applySteps(markdownToDoc("Hello"), [{ stepType: "nonsense" }]),
    ).toThrow(RevisionReplayError);
  });

  it("throws when a position falls outside the document", () => {
    // prosemirror raises a RangeError here rather than reporting `failed`;
    // callers still need one error type meaning "this cannot be replayed".
    expect(() =>
      applySteps(markdownToDoc("Hi"), [
        { stepType: "replace", from: 9999, to: 9999 },
      ]),
    ).toThrow(RevisionReplayError);
  });

  it("leaves the input document untouched", () => {
    const doc = markdownToDoc("Hello");
    applySteps(
      doc,
      stepsFor("Hello", (tr) => tr.insert(6, contentSchema.text("!"))),
    );

    expect(doc.textContent).toBe("Hello");
  });
});

describe("rebuildDoc", () => {
  it("returns the snapshot when there are no deltas", () => {
    const snapshot = docToJson(markdownToDoc("## Title\n\nBody"));

    expect(rebuildDoc(snapshot, []).textContent).toBe("TitleBody");
  });

  it("replays deltas recorded after the snapshot", () => {
    const snapshot = docToJson(markdownToDoc("Hello"));
    const first = stepsFor("Hello", (tr) =>
      tr.insert(6, contentSchema.text(" world")),
    );

    expect(rebuildDoc(snapshot, [first]).textContent).toBe("Hello world");
  });

  it("rejects a corrupt snapshot", () => {
    expect(() => rebuildDoc({ type: "nonsense" }, [])).toThrow(
      RevisionReplayError,
    );
  });
});

describe("shouldCoalesce", () => {
  const now = new Date("2026-08-27T12:00:00.000Z");
  const base = {
    kind: "delta",
    author: "user",
    createdAt: "2026-08-27T11:58:00.000Z",
  };

  it("folds a recent edit from the same author", () => {
    expect(shouldCoalesce(base, "user", now)).toBe(true);
  });

  it("starts a new revision once the window has passed", () => {
    expect(
      shouldCoalesce(
        { ...base, createdAt: "2026-08-27T11:50:00.000Z" },
        "user",
        now,
      ),
    ).toBe(false);
  });

  it("never folds another author's edit into this one", () => {
    // The agent's writes must stay separately revertible from the user's.
    expect(shouldCoalesce(base, "agent", now)).toBe(false);
  });

  it("never folds onto a snapshot", () => {
    expect(shouldCoalesce({ ...base, kind: "snapshot" }, "user", now)).toBe(
      false,
    );
  });

  it("starts a new revision when there is no history yet", () => {
    expect(shouldCoalesce(null, "user", now)).toBe(false);
  });
});

describe("isSnapshotSeq", () => {
  it("marks every 50th revision", () => {
    expect(isSnapshotSeq(50)).toBe(true);
    expect(isSnapshotSeq(100)).toBe(true);
  });

  it("leaves the rest as deltas", () => {
    expect(isSnapshotSeq(49)).toBe(false);
    expect(isSnapshotSeq(51)).toBe(false);
  });
});
