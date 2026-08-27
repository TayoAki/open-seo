import { RevisionReplayError } from "@/shared/content/revisions";

/**
 * Parse a stored revision payload.
 *
 * Strict on purpose: a payload that cannot be read is a delta that cannot be
 * replayed, and treating it as "no steps" would rebuild a document the user
 * never had. Failing here is what keeps a wrong restore impossible.
 */
export function parseSteps(payload: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch (cause) {
    throw new RevisionReplayError(
      `Revision payload is not JSON: ${String(cause)}`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new RevisionReplayError("Revision payload is not a list of steps");
  }
  return parsed;
}
