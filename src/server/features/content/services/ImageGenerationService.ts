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

type OpenRouterImage = { image_url?: { url?: string } };
type OpenRouterMessage = { images?: OpenRouterImage[] };
type OpenRouterResponse = { choices?: { message?: OpenRouterMessage }[] };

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
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    // The provider's own message can carry account details; report the class of
    // failure and let the logs hold the rest.
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "The image model did not return an image",
    );
  }

  const payload: OpenRouterResponse = await response.json();
  const dataUrl = payload.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  const decoded = dataUrl ? decodeDataUrl(dataUrl) : null;
  if (!decoded) {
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
    prompt,
  );
}

export const ImageGenerationService = { generate };
