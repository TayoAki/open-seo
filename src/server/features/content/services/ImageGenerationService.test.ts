import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageGenerationService } from "./ImageGenerationService";
import { MediaService } from "@/server/features/content/services/MediaService";

vi.mock("@/server/features/content/services/MediaService", () => ({
  MediaService: { upload: vi.fn() },
}));
vi.mock("@/server/lib/runtime-env", () => ({
  getRequiredEnvValue: vi.fn().mockResolvedValue("test-key"),
  getOptionalEnvValue: vi.fn().mockResolvedValue(undefined),
}));

const media = vi.mocked(MediaService);

// A 1x1 PNG, as a provider would return it.
const DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const respond = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });

beforeEach(() => {
  media.upload.mockResolvedValue({ id: "m1", url: "/api/media/m1" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("generate", () => {
  it("stores the decoded image and its prompt", async () => {
    vi.stubGlobal(
      "fetch",
      respond(200, {
        choices: [{ message: { images: [{ image_url: { url: DATA_URL } }] } }],
      }),
    );

    const result = await ImageGenerationService.generate("p1", "a1", "a chart");

    expect(result).toEqual({ id: "m1", url: "/api/media/m1" });
    expect(media.upload).toHaveBeenCalledWith(
      "p1",
      "a1",
      expect.objectContaining({ type: "image/png" }),
      "ai",
      "a chart",
    );
  });

  it("reports a declined prompt as the user's to fix, not an outage", async () => {
    // Reporting a policy refusal as UPSTREAM_UNAVAILABLE sent people to check
    // their API key when the prompt was the problem.
    vi.stubGlobal(
      "fetch",
      respond(400, { error: { message: "Blocked by content policy" } }),
    );

    await expect(
      ImageGenerationService.generate("p1", "a1", "something disallowed"),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("catches a refusal that arrives as a normal 200 with no image", async () => {
    vi.stubGlobal(
      "fetch",
      respond(200, {
        choices: [
          {
            finish_reason: "content_filter",
            message: { content: "I can't create that." },
          },
        ],
      }),
    );

    await expect(
      ImageGenerationService.generate("p1", "a1", "something disallowed"),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("still reports a genuine provider failure as an outage", async () => {
    vi.stubGlobal("fetch", respond(502, { error: { message: "bad gateway" } }));

    await expect(
      ImageGenerationService.generate("p1", "a1", "a chart"),
    ).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  });

  it("rejects an empty prompt before calling the provider", async () => {
    const fetchMock = respond(200, {});
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      ImageGenerationService.generate("p1", "a1", "   "),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never stores anything when generation fails", async () => {
    vi.stubGlobal("fetch", respond(502, {}));

    await expect(
      ImageGenerationService.generate("p1", "a1", "a chart"),
    ).rejects.toThrow();
    expect(media.upload).not.toHaveBeenCalled();
  });
});
