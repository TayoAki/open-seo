import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import { MediaService } from "@/server/features/content/services/MediaService";
import {
  getOptionalEnvValue,
  getRequiredEnvValue,
} from "@/server/lib/runtime-env";

// Image generation over OpenRouter's image-capable chat models, using the same
// OPENROUTER_API_KEY that already gates every other AI feature — no second
// credential for self-hosters to configure.

const DEFAULT_IMAGE_MODEL = "google/gemini-2.5-flash-image";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// The provider's response is untrusted external data, so it is narrowed with
// Zod rather than asserted into a shape. `.loose()` throughout: OpenRouter adds
// fields, and a new one must not fail an otherwise usable response.
const openRouterResponseSchema = z.looseObject({
  choices: z
    .array(
      z.looseObject({
        finish_reason: z.string().nullish(),
        message: z
          .looseObject({
            content: z.string().nullish(),
            images: z
              .array(
                z.looseObject({
                  image_url: z
                    .looseObject({ url: z.string().nullish() })
                    .nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
  error: z.looseObject({ message: z.string().nullish() }).nullish(),
});

async function readBody(response: Response) {
  const parsed = await response
    .json()
    .then((body: unknown) => openRouterResponseSchema.safeParse(body))
    .catch(() => null);
  return parsed?.success ? parsed.data : null;
}

// A prompt the provider declined is the user's to fix, not an outage. These are
// the shapes OpenRouter and the upstream image models use to say "refused";
// matched loosely because the wording differs per provider and changes.
const REFUSAL_MARKERS = [
  "safety",
  "content policy",
  "content_policy",
  "blocked",
  "prohibited",
  "moderation",
  "violat",
];

function isRefusal(text: string | undefined): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return REFUSAL_MARKERS.some((marker) => lower.includes(marker));
}

const REFUSAL_MESSAGE =
  "The image model declined that prompt. Rephrase what the picture should show and try again.";

/** Pull the base64 payload out of a `data:image/png;base64,...` URL. */
function decodeDataUrl(url: string) {
  const match = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(url);
  if (!match) return null;
  const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
  return { mimeType: match[1], bytes };
}

async function generate(
  projectId: string,
  articleId: string,
  prompt: string,
): Promise<{ id: string; url: string }> {
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Describe what the image should show",
    );
  }

  const apiKey = await getRequiredEnvValue("OPENROUTER_API_KEY");
  const model =
    (await getOptionalEnvValue("OPENROUTER_IMAGE_MODEL")) ??
    DEFAULT_IMAGE_MODEL;

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      modalities: ["image", "text"],
      messages: [{ role: "user", content: trimmed }],
    }),
  });

  if (!response.ok) {
    // Read the body before deciding: a 400 carrying a policy refusal is the
    // user's to fix, while a 502 is ours. Reporting both as "unavailable" sent
    // people to check their API key when the prompt was the problem.
    const body = await readBody(response);

    if (isRefusal(body?.error?.message ?? undefined)) {
      throw new AppError("VALIDATION_ERROR", REFUSAL_MESSAGE);
    }
    // The provider's own message can carry account details; report the class of
    // failure and let the logs hold the rest.
    console.error("[image-generation] provider error", {
      status: response.status,
    });
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "The image model did not return an image",
    );
  }

  const payload = await readBody(response);
  const choice = payload?.choices?.[0];
  const dataUrl = choice?.message?.images?.[0]?.image_url?.url;
  const decoded = dataUrl ? decodeDataUrl(dataUrl) : null;

  if (!decoded) {
    // A refused prompt often comes back 200 with prose explaining why and no
    // image at all, so the refusal check has to run here too.
    if (
      choice?.finish_reason === "content_filter" ||
      isRefusal(choice?.message?.content ?? undefined)
    ) {
      throw new AppError("VALIDATION_ERROR", REFUSAL_MESSAGE);
    }
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "The image model returned no usable image",
    );
  }

  return MediaService.upload(
    projectId,
    articleId,
    {
      bytes: decoded.bytes.buffer,
      type: decoded.mimeType,
      size: decoded.bytes.byteLength,
    },
    "ai",
    trimmed,
  );
}

export const ImageGenerationService = { generate };
