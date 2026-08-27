# Cloudflare Self-Hosting: Operations

Day-to-day tasks after [initial setup](./SELF_HOSTING_CLOUDFLARE.md): connect the MCP server and manage telemetry. Updating and teammate access are covered in the [deploy guide](./SELF_HOSTING_CLOUDFLARE.md) (or the [legacy page](./SELF_HOSTING_CLOUDFLARE_LEGACY.md) for pre-alchemy deployments).

## Connect the MCP server through Cloudflare Access

Use the same Cloudflare Access application that protects your OpenSEO Worker.
Managed OAuth is required for MCP clients and is not enabled by default.

1. Open Cloudflare Zero Trust.
2. Go to `Access controls` -> `Applications`.
3. Find your OpenSEO application, then select `Edit`.
4. Go to `Additional settings` -> `OAuth`.
5. Turn on `Managed OAuth`.
6. In `Managed OAuth settings`, allow the redirect URIs your MCP clients use:
   - Allow `localhost` / loopback clients for CLI and desktop agents (Codex
     CLI, Claude Code) that register `http://localhost:PORT/callback`.
   - Add HTTPS redirect URIs for web connectors (a path may end in `/*`).
   - Without this, clients can't finish [Dynamic Client Registration](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/)
     and log in but expose no tools.
7. Save.

MCP clients should connect to:

```text
https://YOUR_WORKER_HOSTNAME/mcp
```

## AI features and what leaves your install

Setting `OPENROUTER_API_KEY` enables SAM and article drafting. With it set:

- **Prompts, your project's context, and article text are sent to OpenRouter**
  and on to whichever model serves the request. That includes the project memory
  block (business overview, positioning, writing preferences) and the draft the
  agent is working on.
- **Article images you generate are produced by an image model** (`OPENROUTER_IMAGE_MODEL`,
  default `google/gemini-2.5-flash-image`). The prompt is stored alongside the
  image so any picture in a published article can be traced back to what asked
  for it.
- **OpenSEO does not filter image prompts.** The model provider's own safety
  layer is the only content control; if you point `OPENROUTER_IMAGE_MODEL` at a
  permissive model, there is nothing else between a prompt and a generated
  image. A refusal from the provider is surfaced to the user as a prompt problem
  rather than an outage.
- **Generated and uploaded images are served unauthenticated** from
  `/api/media/<id>` on your own domain, out of your R2 bucket. The id is a
  random UUID, so the URL is the capability — the same model as any CDN asset.
  Anyone with the link can fetch the image without signing in.

Leave `OPENROUTER_API_KEY` unset and none of the above applies: the content
editor, version history, SEO panel and export all work without a model, and the
drafting controls are hidden.

## Telemetry

OpenSEO collects anonymized telemetry for core usage events: heartbeats with aggregate counts (installs, users, projects, feature usage) tied to a random install ID, sent every 5 minutes during the first two hours after install, then at most once daily. No URLs, keywords, prompts, emails, or IP-derived location are collected, and idle installs send nothing.

To disable it, set `OPENSEO_TELEMETRY_DISABLED=1` in `.env.selfhost` and redeploy. Docker and [legacy deployments](./SELF_HOSTING_CLOUDFLARE_LEGACY.md): set it (or `DO_NOT_TRACK=1`) as an environment variable / Worker variable instead.
